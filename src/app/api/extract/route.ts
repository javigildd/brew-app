import { NextResponse } from "next/server";
import {
  extractCoffeeFromImages,
  MAX_IMAGES,
  NO_KEY,
  type ImageInput,
  type ImageMediaType,
} from "@/lib/anthropic";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED: ImageMediaType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

// Accepts one or more `image` form fields (photos of the same bag, e.g. front
// and back) and returns a single merged set of fields.
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const files = form
      .getAll("image")
      .filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }
    if (files.length > MAX_IMAGES) {
      return NextResponse.json(
        { error: `Too many images (max ${MAX_IMAGES})` },
        { status: 400 },
      );
    }

    const images: ImageInput[] = [];
    for (const file of files) {
      const mediaType = (file.type || "image/jpeg") as ImageMediaType;
      if (!ALLOWED.includes(mediaType)) {
        return NextResponse.json(
          { error: `Unsupported image type: ${mediaType}` },
          { status: 400 },
        );
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      images.push({ base64: bytes.toString("base64"), mediaType });
    }

    const apiKey = req.headers.get("x-anthropic-key");
    const data = await extractCoffeeFromImages(images, apiKey);
    return NextResponse.json(data);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : "Extraction failed";
    if (message === NO_KEY) {
      return NextResponse.json({ error: NO_KEY }, { status: 400 });
    }
    if (status === 401) {
      return NextResponse.json({ error: "INVALID_KEY" }, { status: 401 });
    }
    console.error("extract error", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
