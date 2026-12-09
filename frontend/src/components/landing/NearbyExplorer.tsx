"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { STATUS_STYLE } from "@/components/FeedCard";
import { OverviewMap } from "@/components/maps";
import { formatDistance, timeAgo, useApi } from "@/lib/hooks";
import type { Feed, LatLng, ReportStatus } from "@/lib/types";

// The landing page's "what is happening near me", for visitors without an
// account: GET /feed/public returns summaries with rounded locations, and
// nothing opens without logging in.

const PUNE: LatLng = { lat: 18.5204, lng: 73.8567 };
const RADII = [1_000, 5_000, 10_000, 25_000];
const SHOWN = 6;

const LABEL: Partial<Record<ReportStatus, string>> = {
  SUBMITTED: "Reported",
  UNDER_REVIEW: "Under review",
  REOPENED: "Reopened",
  VERIFIED: "Being fixed",
  RESOLUTION_PENDING: "Almost fixed",
  RESOLVED: "Fixed",
};

export function NearbyExplorer() {
  const [place, setPlace] = useState<{ center: LatLng; label: string }>({ center: PUNE, label: "central Pune" });
  const [radius, setRadius] = useState(5_000);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const feed = useApi<Feed>(
    mounted ? `/feed/public?lat=${place.center.lat}&lng=${place.center.lng}&radiusMeters=${radius}` : null
  );
  const items = feed.data?.items ?? [];

  const locate = () => {
    if (!("geolocation" in navigator)) {
      setLocationError("Your browser can't share a location.");
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPlace({ center: { lat: position.coords.latitude, lng: position.coords.longitude }, label: "you" });
        setLocating(false);
      },
      () => {
        setLocationError("Location was blocked, so we're showing central Pune.");
        setLocating(false);
      },
      { timeout: 10_000 }
    );
  };

  const stats = [
    { label: "Reported", value: feed.data?.stats.reported, tone: "text-amber-300" },
    { label: "Being fixed", value: feed.data?.stats.inProgress, tone: "text-sky-300" },
    { label: "Fixed", value: feed.data?.stats.resolved, tone: "text-emerald-300" },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-lg shadow-emerald-950/30 transition hover:-translate-y-0.5 hover:bg-emerald-50 disabled:opacity-70"
          >
            <span aria-hidden className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
            </span>
            {locating ? "Finding you…" : "Use my location"}
          </button>
          <div role="group" aria-label="Search radius" className="flex rounded-full bg-white/10 p-1 ring-1 ring-white/15">
            {RADII.map((meters) => (
              <button
                key={meters}
                type="button"
                aria-pressed={radius === meters}
                onClick={() => setRadius(meters)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  radius === meters ? "bg-emerald-400 text-emerald-950" : "text-emerald-100/80 hover:text-white"
                }`}
              >
                {meters / 1000} km
              </button>
            ))}
          </div>
        </div>
        {locationError && <p className="text-sm text-amber-200">{locationError}</p>}

        <div className="overflow-hidden rounded-3xl ring-1 ring-white/15">
          <OverviewMap
            height={420}
            area={{ center: place.center, radiusMeters: radius }}
            points={items.map((item) => ({
              id: item.id,
              label: `${item.title} · ${LABEL[item.status] ?? ""}`,
              location: item.location,
              color: STATUS_STYLE[item.status].dot,
            }))}
          />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-3">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10">
              <dt className="text-xs font-medium text-emerald-100/70">{stat.label}</dt>
              <dd className={`mt-1 text-3xl font-bold tabular-nums ${stat.tone}`}>{stat.value ?? "–"}</dd>
            </div>
          ))}
        </dl>

        <ul className="flex flex-1 flex-col gap-2" aria-live="polite" aria-busy={feed.loading}>
          {feed.loading && items.length === 0
            ? Array.from({ length: 4 }, (_, index) => <li key={index} className="h-16 animate-pulse rounded-2xl bg-white/[0.06]" />)
            : items.slice(0, SHOWN).map((item) => (
                <li key={item.id}>
                  <Link
                    href="/login"
                    className="group flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/10 transition hover:bg-white/[0.1]"
                  >
                    <span
                      aria-hidden
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg"
                      style={{ backgroundColor: `${STATUS_STYLE[item.status].dot}33` }}
                    >
                      {STATUS_STYLE[item.status].icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-white">{item.title}</span>
                      <span className="block truncate text-xs text-emerald-100/60">
                        {item.categoryName} · {formatDistance(item.distanceMeters)} away · {timeAgo(item.updatedAt)}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white" style={{ backgroundColor: STATUS_STYLE[item.status].dot }}>
                      {LABEL[item.status]}
                    </span>
                  </Link>
                </li>
              ))}
          {!feed.loading && items.length === 0 && (
            <li className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 p-8 text-center">
              <span className="text-3xl" aria-hidden>🌤️</span>
              <p className="mt-2 font-semibold">All quiet near {place.label}.</p>
              <p className="text-sm text-emerald-100/70">Spotted something? Be the first to report it.</p>
            </li>
          )}
          {feed.error && <li className="text-sm text-amber-200">Couldn&apos;t load nearby issues right now.</li>}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 p-4 text-emerald-950">
          <p className="text-sm font-semibold">
            {items.length > SHOWN ? `+${items.length - SHOWN} more nearby. ` : ""}Log in to follow, comment and report.
          </p>
          <Link href="/login" className="rounded-full bg-emerald-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black">
            Log in →
          </Link>
        </div>
      </div>
    </div>
  );
}
