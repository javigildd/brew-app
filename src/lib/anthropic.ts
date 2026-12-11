// Server-only: send a coffee-bag photo to Claude vision and get structured data.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { RoastLevel, RoastPurpose } from "./types";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";

// Thrown when neither a per-request key nor a server env key is available.
export const NO_KEY = "NO_ANTHROPIC_KEY";

let envClient: Anthropic | null = null;
function clientFor(apiKey?: string | null): Anthropic {
  // A user-supplied (BYOK) key takes precedence over the server's env key.
  if (apiKey) return new Anthropic({ apiKey });
  if (!process.env.ANTHROPIC_API_KEY) throw new Error(NO_KEY);
  if (!envClient) envClient = new Anthropic();
  return envClient;
}

// Cheap call to confirm a key is valid (used by Settings → verify).
export async function verifyApiKey(apiKey: string): Promise<void> {
  await new Anthropic({ apiKey }).messages.create({
    model: MODEL,
    max_tokens: 1,
    messages: [{ role: "user", content: "ping" }],
  });
}

export type ImageMediaType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif";

export interface ExtractedCoffee {
  roaster: string | null;
  name: string | null;
  country: string | null;
  region: string | null;
  producer: string | null;
  variety: string | null;
  process: string | null;
  altitude: string | null;
  tasting_notes: string[];
  roast_level: RoastLevel | null;
  roast_purpose: RoastPurpose | null;
  decaf: boolean;
  weight_grams: number | null;
}

const SYSTEM_PROMPT = `You are an expert specialty-coffee assistant. You read one or more photos of the SAME coffee bag/package (for example the front and the back) and extract the printed information into structured fields.

Rules:
- When several photos are given, combine the information from all of them into one result: a field printed on any side counts. If two photos disagree, prefer the more specific or more legible printing.
- Only use information that is actually visible on the package. Do NOT invent or guess.
- If a field is not present, return null for it (or an empty array for tasting_notes).
- Keep brand names, coffee names, origins and producer names exactly as printed (do not translate them).
- "country" is the country of origin only (e.g. "Ethiopia", "Colombia"). For a blend, list the countries comma-separated.
- "region" is the growing region / area / department within the country (e.g. "Yirgacheffe", "Huila"), NOT the country. Null if not printed.
- "process" is the processing method (e.g. Washed, Natural, Honey, Anaerobic).
- "tasting_notes" is an array of short flavour notes printed on the bag (e.g. ["chocolate", "orange", "caramel"]).
- "roast_level" must be one of: light, medium-light, medium, medium-dark, dark — infer the closest from any printed roast description; null if nothing indicates it.
- "roast_purpose" must be one of: filter, espresso, omni — use "omni" if it says suitable for both / multi-roast / all methods; null if not indicated.
- "weight_grams" is the net weight converted to grams (e.g. 250g -> 250, 12oz -> 340); null if not printed.
- "decaf" is true only if the bag clearly says decaf / descafeinado.
Always call the save_coffee_data tool with your result.`;

const tool: Anthropic.Tool = {
  name: "save_coffee_data",
  description:
    "Record the structured data extracted from the coffee bag photo. Use null for any field not visible on the package.",
  cache_control: { type: "ephemeral" },
  input_schema: {
    type: "object",
    properties: {
      roaster: { type: ["string", "null"], description: "Roaster / brand name" },
      name: { type: ["string", "null"], description: "Coffee name" },
      country: {
        type: ["string", "null"],
        description: "Country of origin only (comma-separated for blends)",
      },
      region: {
        type: ["string", "null"],
        description: "Growing region/area within the country (not the country)",
      },
      producer: {
        type: ["string", "null"],
        description: "Farm, producer or co-op",
      },
      variety: { type: ["string", "null"], description: "Coffee variety/varietal" },
      process: {
        type: ["string", "null"],
        description: "Processing method (Washed, Natural, Honey, ...)",
      },
      altitude: { type: ["string", "null"], description: "Growing altitude" },
      tasting_notes: {
        type: "array",
        items: { type: "string" },
        description: "Short flavour notes printed on the bag",
      },
      roast_level: {
        type: ["string", "null"],
        enum: ["light", "medium-light", "medium", "medium-dark", "dark", null],
        description: "Closest roast level",
      },
      roast_purpose: {
        type: ["string", "null"],
        enum: ["filter", "espresso", "omni", null],
        description: "Intended brew method",
      },
      decaf: { type: "boolean", description: "Whether it is decaffeinated" },
      weight_grams: {
        type: ["integer", "null"],
        description: "Net weight in grams",
      },
    },
    required: ["tasting_notes", "decaf"],
  } as Anthropic.Tool.InputSchema,
};

// Validate/coerce whatever the model returns into a clean ExtractedCoffee.
const ROAST_LEVELS = ["light", "medium-light", "medium", "medium-dark", "dark"] as const;
const ROAST_PURPOSES = ["filter", "espresso", "omni"] as const;

const nullableStr = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    const s = (v ?? "").toString().trim();
    return s.length ? s : null;
  });

const schema = z.object({
  roaster: nullableStr,
  name: nullableStr,
  country: nullableStr,
  region: nullableStr,
  producer: nullableStr,
  variety: nullableStr,
  process: nullableStr,
  altitude: nullableStr,
  tasting_notes: z
    .array(z.string())
    .optional()
    .transform((arr) =>
      (arr ?? [])
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .slice(0, 20),
    ),
  roast_level: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) =>
      ROAST_LEVELS.includes(v as RoastLevel) ? (v as RoastLevel) : null,
    ),
  roast_purpose: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) =>
      ROAST_PURPOSES.includes(v as RoastPurpose) ? (v as RoastPurpose) : null,
    ),
  decaf: z
    .union([z.boolean(), z.null()])
    .optional()
    .transform((v) => v === true),
  weight_grams: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((v) => {
      const n = typeof v === "string" ? parseInt(v, 10) : v;
      return typeof n === "number" && Number.isFinite(n) && n > 0
        ? Math.round(n)
        : null;
    }),
});

export interface ImageInput {
  base64: string; // raw base64, no data: prefix
  mediaType: ImageMediaType;
}

// Up to this many photos of the same bag are read together (front + back).
export const MAX_IMAGES = 2;

export async function extractCoffeeFromImages(
  images: ImageInput[],
  apiKey?: string | null,
): Promise<ExtractedCoffee> {
  if (images.length === 0) throw new Error("No images provided");
  if (images.length > MAX_IMAGES) {
    throw new Error(`Too many images (max ${MAX_IMAGES})`);
  }
  const content: Anthropic.ContentBlockParam[] = [
    ...images.map(
      (img): Anthropic.ImageBlockParam => ({
        type: "image",
        source: {
          type: "base64",
          media_type: img.mediaType,
          data: img.base64,
        },
      }),
    ),
    {
      type: "text",
      text:
        images.length > 1
          ? `These ${images.length} photos show the same coffee package (different sides). Extract the coffee data combining all of them.`
          : "Extract the coffee data from this package photo.",
    },
  ];

  const response = await clientFor(apiKey).messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: [
      {
        type: "text",
        text: SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: [tool],
    tool_choice: { type: "tool", name: "save_coffee_data" },
    messages: [{ role: "user", content }],
  });

  const toolUse = response.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
  );
  if (!toolUse) {
    throw new Error("Model did not return structured coffee data");
  }
  return schema.parse(toolUse.input);
}
