// Server-only Supabase client using the service-role key.
// Never import this from a "use client" component.
import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set",
    );
  }
  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

export const PHOTO_BUCKET = "coffee-photos";

// Storage object path from a public URL in the photo bucket (null if it
// does not point into our bucket).
export function photoPathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const path = url.split(`/${PHOTO_BUCKET}/`)[1];
  return path ? decodeURIComponent(path) : null;
}
