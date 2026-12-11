import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase, PHOTO_BUCKET } from "@/lib/supabase";
import { coffeeInput } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("coffees")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data ?? []);
}

// Upload one bag photo under a random name; returns its path + public URL.
async function uploadPhoto(
  supabase: SupabaseClient,
  image: File,
): Promise<{ path: string; url: string }> {
  const ext = (image.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const path = `${crypto.randomUUID()}.${ext}`;
  const bytes = Buffer.from(await image.arrayBuffer());
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, bytes, { contentType: image.type, upsert: false });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
  const url = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data
    .publicUrl;
  return { path, url };
}

function fileOrNull(v: FormDataEntryValue | null): File | null {
  return v instanceof File && v.size > 0 ? v : null;
}

// multipart form: `data` (JSON fields), optional `image` (cover / front) and
// optional `image2` (second photo, e.g. back of the bag).
export async function POST(req: Request) {
  const supabase = getSupabase();
  const uploaded: string[] = [];
  try {
    const form = await req.formData();
    const raw = form.get("data");
    if (typeof raw !== "string") {
      return NextResponse.json({ error: "Missing data" }, { status: 400 });
    }
    const parsed = coffeeInput.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid data" },
        { status: 400 },
      );
    }
    const fields = parsed.data;

    let photo_url: string | null = null;
    let photo_url_2: string | null = null;
    const image = fileOrNull(form.get("image"));
    const image2 = fileOrNull(form.get("image2"));
    if (image) {
      const up = await uploadPhoto(supabase, image);
      uploaded.push(up.path);
      photo_url = up.url;
    }
    if (image2) {
      const up = await uploadPhoto(supabase, image2);
      uploaded.push(up.path);
      photo_url_2 = up.url;
    }

    const { data, error } = await supabase
      .from("coffees")
      .insert({ ...fields, photo_url, photo_url_2 })
      .select("*")
      .single();
    if (error) {
      // Don't leave orphan photos in Storage if the row never got created.
      if (uploaded.length) {
        await supabase.storage.from(PHOTO_BUCKET).remove(uploaded);
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    if (uploaded.length) {
      await supabase.storage.from(PHOTO_BUCKET).remove(uploaded);
    }
    const message = err instanceof Error ? err.message : "Create failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
