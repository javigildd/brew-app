import { NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { getSupabase, PHOTO_BUCKET, photoPathFromUrl } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

// Which photo to rotate: 1 = cover (photo_url), 2 = second photo (photo_url_2).
const input = z.object({
  slot: z.union([z.literal(1), z.literal(2)]).optional(),
});
const COLUMN = { 1: "photo_url", 2: "photo_url_2" } as const;

// Rotate a bag photo 90° clockwise: re-encode, upload under a new path
// (so browser/CDN caches never serve the stale orientation), point the row
// at it and delete the old object. Body: { slot?: 1 | 2 } (default 1).
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const supabase = getSupabase();

  const body = await req.json().catch(() => ({}));
  const parsed = input.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid data" }, { status: 400 });
  }
  const column = COLUMN[parsed.data.slot ?? 1];

  const { data: coffee, error: fetchErr } = await supabase
    .from("coffees")
    .select(column)
    .eq("id", id)
    .single();
  if (fetchErr || !coffee) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const currentUrl = (coffee as Record<string, string | null>)[column];
  if (!currentUrl) {
    return NextResponse.json({ error: "No photo to rotate" }, { status: 400 });
  }

  const oldPath = photoPathFromUrl(currentUrl);
  if (!oldPath) {
    return NextResponse.json({ error: "Unrecognized photo URL" }, { status: 400 });
  }

  const { data: file, error: dlErr } = await supabase.storage
    .from(PHOTO_BUCKET)
    .download(oldPath);
  if (dlErr || !file) {
    return NextResponse.json(
      { error: `Photo download failed: ${dlErr?.message ?? "unknown"}` },
      { status: 500 },
    );
  }

  const original = Buffer.from(await file.arrayBuffer());
  // autoOrient bakes any EXIF orientation into pixels before the extra 90°,
  // since the re-encode below drops metadata.
  const rotated = await sharp(original, { autoOrient: true })
    .rotate(90)
    .jpeg({ quality: 88 })
    .toBuffer();

  const newPath = `${crypto.randomUUID()}.jpg`;
  const { error: upErr } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(newPath, rotated, { contentType: "image/jpeg", upsert: false });
  if (upErr) {
    return NextResponse.json(
      { error: `Photo upload failed: ${upErr.message}` },
      { status: 500 },
    );
  }

  const newUrl = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(newPath)
    .data.publicUrl;
  const { data, error } = await supabase
    .from("coffees")
    .update({ [column]: newUrl })
    .eq("id", id)
    .select("*")
    .single();
  if (error) {
    // Roll back the orphan upload; keep the old photo in place.
    await supabase.storage.from(PHOTO_BUCKET).remove([newPath]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.storage.from(PHOTO_BUCKET).remove([oldPath]);
  return NextResponse.json(data);
}
