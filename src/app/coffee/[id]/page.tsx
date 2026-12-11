"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import useSWR from "swr";
import {
  ChevronLeft,
  Pencil,
  Milk,
  Snowflake,
  RotateCw,
  Funnel,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import CoffeeForm, { type CoffeeFormValues } from "@/components/CoffeeForm";
import BrewForm from "@/components/BrewForm";
import RecipeForm from "@/components/RecipeForm";
import { Stars, LikeBadge } from "@/components/Rating";
import { fetcher, apiSend } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatTime, ratio, coffeeCountry, coffeeRegion } from "@/lib/format";
import { CHIP_BASE, countryColor, processColor, roastColor } from "@/lib/colors";
import {
  ROAST_LEVELS,
  ROAST_PURPOSES,
  DRINK_TYPES,
  BREW_METHODS,
  MILK_TYPES,
  optLabel,
} from "@/lib/types";
import type {
  CoffeeDetail,
  Coffee,
  Brew,
  Recipe,
} from "@/lib/types";
import type { BrewInput, RecipeInput } from "@/lib/validation";

type PhotoSlot = { slot: 1 | 2; url: string };
// Photos on a coffee, keeping the column slot so rotate knows what to touch.
function photosOf(c: Coffee): PhotoSlot[] {
  const out: PhotoSlot[] = [];
  if (c.photo_url) out.push({ slot: 1, url: c.photo_url });
  if (c.photo_url_2) out.push({ slot: 2, url: c.photo_url_2 });
  return out;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex justify-between gap-4 border-b border-crema/50 py-1.5 text-sm last:border-0">
      <span className="text-coffee/60">{label}</span>
      <span className="text-right font-medium text-espresso">{value}</span>
    </div>
  );
}

export default function CoffeeDetailPage() {
  const { t, lang } = useI18n();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { data, isLoading, mutate } = useSWR<CoffeeDetail>(
    id ? `/api/coffees/${id}` : null,
    fetcher,
  );

  const [editing, setEditing] = useState(false);
  const [showBrew, setShowBrew] = useState(false);
  const [showRecipe, setShowRecipe] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [hopperBusy, setHopperBusy] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  // Index into photosOf(coffee) of the photo currently displayed.
  const [activePhoto, setActivePhoto] = useState(0);
  // Back to the cover photo when navigating to another coffee.
  useEffect(() => {
    setActivePhoto(0);
  }, [id]);

  // Close the full-size photo with Escape.
  useEffect(() => {
    if (!showPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowPhoto(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPhoto]);

  const rotatePhoto = async () => {
    if (rotating || !data) return;
    const slot = photosOf(data.coffee)[activePhoto]?.slot;
    if (!slot) return;
    setRotating(true);
    try {
      await apiSend(`/api/coffees/${id}/rotate`, "POST", { slot });
      mutate();
    } finally {
      setRotating(false);
    }
  };

  const toggleHopper = async () => {
    if (hopperBusy || !data) return;
    setHopperBusy(true);
    try {
      await apiSend("/api/hopper", "POST", {
        coffee_id: data.coffee.in_hopper ? null : id,
      });
      mutate();
    } finally {
      setHopperBusy(false);
    }
  };

  if (isLoading || !data) {
    return (
      <AppShell>
        <p className="py-10 text-center text-coffee/60">{t("loading")}</p>
      </AppShell>
    );
  }

  const { coffee, brews, recipes } = data;
  const photos = photosOf(coffee);
  const photo: PhotoSlot | null =
    photos[Math.min(activePhoto, photos.length - 1)] ?? null;
  const photoLabel = (p: PhotoSlot) =>
    p.slot === 1 ? t("photo_front") : t("photo_back");
  const country = coffeeCountry(coffee);
  const region = coffeeRegion(coffee);

  const saveCoffee = async (values: CoffeeFormValues) => {
    await apiSend(`/api/coffees/${id}`, "PATCH", values);
    setEditing(false);
    mutate();
  };

  const deleteCoffee = async () => {
    if (!confirm(t("confirm_delete"))) return;
    await apiSend(`/api/coffees/${id}`, "DELETE");
    router.push("/");
    router.refresh();
  };

  const addBrew = async (v: BrewInput) => {
    await apiSend("/api/brews", "POST", v);
    setShowBrew(false);
    mutate();
  };
  const delBrew = async (b: Brew) => {
    if (!confirm(t("confirm_delete"))) return;
    await apiSend(`/api/brews/${b.id}`, "DELETE");
    mutate();
  };
  const addRecipe = async (v: RecipeInput) => {
    await apiSend("/api/recipes", "POST", v);
    setShowRecipe(false);
    mutate();
  };
  const delRecipe = async (r: Recipe) => {
    if (!confirm(t("confirm_delete"))) return;
    await apiSend(`/api/recipes/${r.id}`, "DELETE");
    mutate();
  };

  if (editing) {
    const dv: Partial<CoffeeFormValues> = {
      date_added: coffee.date_added,
      roaster: coffee.roaster,
      name: coffee.name,
      country,
      region,
      producer: coffee.producer,
      variety: coffee.variety,
      process: coffee.process,
      altitude: coffee.altitude,
      tasting_notes: coffee.tasting_notes,
      roast_level: coffee.roast_level,
      roast_purpose: coffee.roast_purpose,
      decaf: coffee.decaf,
      weight_grams: coffee.weight_grams,
      price: coffee.price,
      currency: coffee.currency,
      rating: coffee.rating,
      verdict: coffee.verdict,
      comments: coffee.comments,
    };
    return (
      <AppShell>
        <h1 className="mb-4 font-serif text-2xl font-semibold tracking-tight text-espresso">
          {t("edit")}
        </h1>
        <CoffeeForm
          defaultValue={dv}
          submitLabel={t("save")}
          onSubmit={saveCoffee}
          onCancel={() => setEditing(false)}
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <button
        onClick={() => router.push("/")}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-espresso"
      >
        <ChevronLeft size={16} /> {t("back")}
      </button>

      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        {/* Header — left column on desktop */}
        <div className="lg:sticky lg:top-6">
          <div className="card overflow-hidden">
        {photo ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt={coffee.name ?? "coffee"}
              title={t("view_photo")}
              onClick={() => setShowPhoto(true)}
              className="max-h-72 w-full cursor-zoom-in object-cover"
            />
            {photos.length > 1 ? (
              <div className="absolute bottom-2 left-2 flex gap-1.5">
                {photos.map((p, i) => (
                  <button
                    key={p.slot}
                    type="button"
                    onClick={() => setActivePhoto(i)}
                    title={photoLabel(p)}
                    aria-label={photoLabel(p)}
                    aria-pressed={p.slot === photo.slot}
                    className={`h-10 w-10 overflow-hidden rounded-md border bg-surface/85 backdrop-blur transition ${
                      p.slot === photo.slot
                        ? "border-accent ring-2 ring-accent/40"
                        : "border-crema opacity-75 hover:opacity-100"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
            <button
              onClick={rotatePhoto}
              disabled={rotating}
              title={t("rotate_photo")}
              aria-label={t("rotate_photo")}
              className="absolute bottom-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-crema bg-surface/85 text-muted backdrop-blur transition-colors hover:text-espresso disabled:opacity-60"
            >
              <RotateCw size={14} className={rotating ? "animate-spin" : ""} />
            </button>
          </div>
        ) : null}
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-serif text-[1.6rem] font-semibold leading-tight tracking-tight text-espresso">
                {coffee.name || t("none")}
              </h1>
              <p className="text-coffee/70">{coffee.roaster}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              {coffee.rating ? <Stars value={coffee.rating} readOnly /> : null}
              <LikeBadge value={coffee.verdict} />
            </div>
          </div>

          {coffee.tasting_notes?.length ? (
            <div className="flex flex-wrap gap-1.5">
              {coffee.tasting_notes.map((n, i) => (
                <span key={i} className="chip">
                  {n}
                </span>
              ))}
            </div>
          ) : null}

          {/* Color-coded categories: country / process / roast */}
          <div className="flex flex-wrap gap-1.5">
            {country ? (
              <span className={`${CHIP_BASE} ${countryColor(country)}`}>{country}</span>
            ) : null}
            {coffee.process ? (
              <span className={`${CHIP_BASE} ${processColor(coffee.process)}`}>
                {coffee.process}
              </span>
            ) : null}
            {coffee.roast_level ? (
              <span className={`${CHIP_BASE} ${roastColor(coffee.roast_level)}`}>
                {optLabel(ROAST_LEVELS, coffee.roast_level, lang)}
              </span>
            ) : null}
          </div>

          <div className="rounded-lg bg-sand/40 p-3">
            <Row label={t("f_country")} value={country} />
            <Row label={t("f_region")} value={region} />
            <Row label={t("f_producer")} value={coffee.producer} />
            <Row label={t("f_variety")} value={coffee.variety} />
            <Row label={t("f_process")} value={coffee.process} />
            <Row label={t("f_altitude")} value={coffee.altitude} />
            <Row
              label={t("f_roast_level")}
              value={optLabel(ROAST_LEVELS, coffee.roast_level, lang)}
            />
            <Row
              label={t("f_roast_purpose")}
              value={optLabel(ROAST_PURPOSES, coffee.roast_purpose, lang)}
            />
            <Row label={t("f_decaf")} value={coffee.decaf ? t("yes") : null} />
            <Row
              label={t("f_weight")}
              value={coffee.weight_grams ? `${coffee.weight_grams} g` : null}
            />
            <Row
              label={t("f_price")}
              value={
                coffee.price != null
                  ? `${coffee.price} ${coffee.currency ?? ""}`.trim()
                  : null
              }
            />
            <Row
              label={t("f_date_added")}
              value={formatDate(coffee.date_added, lang)}
            />
          </div>

          {coffee.comments ? (
            <p className="rounded-lg bg-sand/40 p-3 text-sm italic text-espresso">
              “{coffee.comments}”
            </p>
          ) : null}

          <button
            onClick={toggleHopper}
            disabled={hopperBusy}
            className={`w-full ${coffee.in_hopper ? "btn-accent" : "btn-outline"}`}
          >
            <Funnel size={15} />
            {coffee.in_hopper ? t("hopper_title") : t("hopper_set")}
          </button>

          <div className="flex gap-2 pt-1">
            <button onClick={() => setEditing(true)} className="btn-outline flex-1">
              <Pencil size={15} /> {t("edit")}
            </button>
            <button onClick={deleteCoffee} className="btn-ghost text-danger hover:bg-danger/10">
              {t("delete")}
            </button>
          </div>
        </div>
          </div>
        </div>

        {/* Recipes + Brews — right column on desktop */}
        <div className="mt-6 space-y-6 lg:mt-0">
      {/* Recipes */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-espresso">
            {t("detail_recipes")}
          </h2>
          {!showRecipe ? (
            <button onClick={() => setShowRecipe(true)} className="text-sm font-semibold text-terracotta">
              {t("detail_add_recipe")}
            </button>
          ) : null}
        </div>
        {showRecipe ? (
          <RecipeForm
            coffeeId={coffee.id}
            onSubmit={addRecipe}
            onCancel={() => setShowRecipe(false)}
          />
        ) : null}
        <div className="mt-3 space-y-2">
          {recipes.length === 0 && !showRecipe ? (
            <p className="text-sm text-coffee/50">{t("detail_no_recipes")}</p>
          ) : null}
          {recipes.map((r) => (
            <div key={r.id} className="card p-3 text-sm">
              <div className="flex items-start justify-between">
                <span className="font-semibold text-espresso">
                  {r.name || optLabel(BREW_METHODS, r.method, lang) || t("detail_recipes")}
                </span>
                <button onClick={() => delRecipe(r)} className="text-xs font-medium text-danger">
                  {t("delete")}
                </button>
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-coffee/80">
                {r.method ? <span className="chip">{optLabel(BREW_METHODS, r.method, lang)}</span> : null}
                {r.dose_grams && r.yield_grams ? (
                  <span className="chip">
                    {r.dose_grams}g → {r.yield_grams}g ({ratio(r.dose_grams, r.yield_grams)})
                  </span>
                ) : null}
                {r.water_temp_c ? <span className="chip">{r.water_temp_c}°C</span> : null}
                {r.time_seconds ? <span className="chip">{formatTime(r.time_seconds)}</span> : null}
                {r.grind ? <span className="chip">{r.grind}</span> : null}
                {r.milk_ml ? (
                  <span className="chip gap-1">
                    <Milk size={12} /> {r.milk_ml}ml {optLabel(MILK_TYPES, r.milk_type, lang)}
                  </span>
                ) : null}
                {r.ice ? (
                  <span className="chip gap-1">
                    <Snowflake size={12} /> {t("r_ice")}
                  </span>
                ) : null}
              </div>
              {r.notes ? <p className="mt-1 text-coffee/70">{r.notes}</p> : null}
            </div>
          ))}
        </div>
      </section>

      {/* Brews */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-espresso">
            {t("detail_brews")}
          </h2>
          {!showBrew ? (
            <button onClick={() => setShowBrew(true)} className="text-sm font-semibold text-terracotta">
              {t("detail_add_brew")}
            </button>
          ) : null}
        </div>
        {showBrew ? (
          <BrewForm
            coffeeId={coffee.id}
            recipes={recipes}
            onSubmit={addBrew}
            onCancel={() => setShowBrew(false)}
          />
        ) : null}
        <div className="mt-3 space-y-2">
          {brews.length === 0 && !showBrew ? (
            <p className="text-sm text-coffee/50">{t("detail_no_brews")}</p>
          ) : null}
          {brews.map((b) => {
            const recipe = recipes.find((r) => r.id === b.recipe_id);
            return (
              <div key={b.id} className="card p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-semibold text-espresso">
                      {optLabel(DRINK_TYPES, b.drink_type, lang) || t("detail_brews")}
                    </span>
                    <span className="ml-2 text-xs text-coffee/50">
                      {formatDate(b.brew_date, lang)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.rating ? <Stars value={b.rating} readOnly /> : null}
                    <button onClick={() => delBrew(b)} className="text-xs font-medium text-danger">
                      {t("delete")}
                    </button>
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <LikeBadge value={b.verdict} />
                  {recipe ? (
                    <span className="chip">
                      {recipe.name || optLabel(BREW_METHODS, recipe.method, lang)}
                    </span>
                  ) : null}
                </div>
                {b.notes ? <p className="mt-1 text-coffee/70">{b.notes}</p> : null}
              </div>
            );
          })}
        </div>
      </section>
        </div>
      </div>

      {/* Full-size photo overlay */}
      {showPhoto && photo ? (
        <div
          className={`fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-fade-in ${
            photos.length > 1 ? "pb-24" : ""
          }`}
          onClick={() => setShowPhoto(false)}
          role="dialog"
          aria-modal="true"
        >
          <button
            aria-label={t("back")}
            className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X size={18} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.url}
            alt={coffee.name ?? "coffee"}
            className="max-h-full max-w-full rounded-lg object-contain shadow-pop"
          />
          {photos.length > 1 ? (
            <div
              className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {photos.map((p, i) => (
                <button
                  key={p.slot}
                  type="button"
                  onClick={() => setActivePhoto(i)}
                  title={photoLabel(p)}
                  aria-label={photoLabel(p)}
                  aria-pressed={p.slot === photo.slot}
                  className={`h-12 w-12 cursor-pointer overflow-hidden rounded-md border-2 transition ${
                    p.slot === photo.slot
                      ? "border-white"
                      : "border-white/30 opacity-70 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}
