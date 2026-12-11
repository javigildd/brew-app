"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Plus, RefreshCw } from "lucide-react";
import AppShell from "@/components/AppShell";
import CoffeeForm, { type CoffeeFormValues } from "@/components/CoffeeForm";
import { useI18n } from "@/lib/i18n";
import {
  apiSend,
  base64ToBlob,
  fileToResizedBase64,
} from "@/lib/client";
import { apiKeyHeaders } from "@/lib/settings";
import type { ExtractedCoffee } from "@/lib/anthropic";
import type { Coffee } from "@/lib/types";

// Up to two photos of the same bag (front + back). Every photo present is sent
// to /api/extract together, so Claude merges what is printed on each side.
const SLOTS = [0, 1] as const;
type Slot = (typeof SLOTS)[number];
interface Photo {
  base64: string; // resized JPEG, no data: prefix
  preview: string; // data URL for <img>
}

const onlyPhotos = (list: (Photo | null)[]) =>
  list.filter((p): p is Photo => p !== null);

export default function AddPage() {
  const { t } = useI18n();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  // Which slot the next picked file goes into.
  const targetSlot = useRef<Slot>(0);

  const [photos, setPhotos] = useState<(Photo | null)[]>([null, null]);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState(false);
  const [seed, setSeed] = useState<Partial<CoffeeFormValues>>({});
  const [seedKey, setSeedKey] = useState(0);

  const present = onlyPhotos(photos);

  const pick = (slot: Slot) => {
    targetSlot.current = slot;
    fileRef.current?.click();
  };

  // Read all given photos with AI and re-seed the form with the result.
  const extract = async (list: Photo[]) => {
    if (list.length === 0) return;
    setExtractError(false);
    setExtracting(true);
    try {
      const form = new FormData();
      list.forEach((p, i) =>
        form.append("image", base64ToBlob(p.base64, "image/jpeg"), `bag-${i + 1}.jpg`),
      );
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: apiKeyHeaders(),
        body: form,
      });
      if (!res.ok) throw new Error("extract failed");
      const data: ExtractedCoffee = await res.json();
      setSeed({
        roaster: data.roaster,
        name: data.name,
        country: data.country,
        region: data.region,
        producer: data.producer,
        variety: data.variety,
        process: data.process,
        altitude: data.altitude,
        tasting_notes: data.tasting_notes,
        roast_level: data.roast_level,
        roast_purpose: data.roast_purpose,
        decaf: data.decaf,
        weight_grams: data.weight_grams,
      });
      setSeedKey((k) => k + 1);
    } catch {
      setExtractError(true);
    } finally {
      setExtracting(false);
    }
  };

  const onPick = async (file: File) => {
    const slot = targetSlot.current;
    let next: (Photo | null)[];
    try {
      const { base64, mediaType } = await fileToResizedBase64(file);
      next = [...photos];
      next[slot] = { base64, preview: `data:${mediaType};base64,${base64}` };
      setPhotos(next);
    } catch {
      setExtractError(true);
      return;
    }
    await extract(onlyPhotos(next));
  };

  const save = async (values: CoffeeFormValues) => {
    const form = new FormData();
    form.append("data", JSON.stringify(values));
    // Compacted so the first photo present is always the cover (photo_url).
    present.forEach((p, i) =>
      form.append(
        i === 0 ? "image" : "image2",
        base64ToBlob(p.base64, "image/jpeg"),
        `bag-${i + 1}.jpg`,
      ),
    );
    const created = await apiSend<Coffee>("/api/coffees", "POST", form);
    router.push(`/coffee/${created.id}`);
  };

  const slotLabel = (slot: Slot) =>
    slot === 0 ? t("photo_front") : t("photo_back");

  return (
    <AppShell>
      <h1 className="page-title mb-5">{t("add_title")}</h1>

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <div className="mb-5 lg:mb-0 lg:sticky lg:top-6">
          <div className="card p-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                // Reset so re-picking the same file still fires onChange.
                e.target.value = "";
                if (f) onPick(f);
              }}
            />
            {present.length === 0 ? (
              <div className="flex flex-col items-center gap-3.5 py-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-crema bg-sand/60 text-muted">
                  <Camera size={26} strokeWidth={1.8} />
                </div>
                <p className="text-sm text-muted">{t("add_take_photo")}</p>
                <button
                  type="button"
                  className="btn-accent"
                  onClick={() => pick(0)}
                >
                  {t("add_choose_photo")}
                </button>
                <p className="text-xs text-muted/70">{t("add_no_photo_note")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {SLOTS.map((slot) => {
                    const p = photos[slot];
                    return p ? (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => pick(slot)}
                        disabled={extracting}
                        title={t("add_retake")}
                        className="relative aspect-[4/5] overflow-hidden rounded-lg bg-sand ring-1 ring-crema/60 transition-opacity disabled:opacity-60"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.preview}
                          alt={slotLabel(slot)}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                          {slotLabel(slot)}
                        </span>
                        <span
                          aria-hidden
                          className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-crema bg-surface/85 text-muted backdrop-blur"
                        >
                          <RefreshCw size={12} />
                        </span>
                      </button>
                    ) : (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => pick(slot)}
                        disabled={extracting}
                        className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-crema bg-sand/40 text-muted transition-colors hover:bg-sand/70 hover:text-espresso disabled:opacity-60"
                      >
                        <Plus size={20} strokeWidth={1.8} />
                        <span className="text-xs font-medium">
                          {slot === 0 ? t("add_add_front") : t("add_add_back")}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {extracting ? (
                  <p className="flex items-center justify-center gap-2 text-sm font-medium text-coffee">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-coffee/30 border-t-coffee" />
                    {t("add_extracting")}
                  </p>
                ) : extractError ? (
                  <p className="text-center text-sm text-danger">
                    {t("add_extract_error")}
                  </p>
                ) : present.length < 2 ? (
                  <p className="text-center text-xs text-muted">
                    {t("add_second_hint")}
                  </p>
                ) : null}

                {!extracting ? (
                  <button
                    type="button"
                    className="btn-ghost w-full text-xs"
                    onClick={() => extract(present)}
                  >
                    <RefreshCw size={13} /> {t("add_extract_again")}
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
        <div>
          <CoffeeForm
            key={seedKey}
            defaultValue={seed}
            submitLabel={t("save")}
            onSubmit={save}
          />
        </div>
      </div>
    </AppShell>
  );
}
