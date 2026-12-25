"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FeedCard, STATUS_STYLE } from "@/components/FeedCard";
import { OverviewMap } from "@/components/maps";
import { Card, Empty, LinkButton, Loading } from "@/components/ui";
import { useRequireUser } from "@/lib/auth";
import { formatDate, formatDistance, timeAgo, useApi } from "@/lib/hooks";
import { useRealtime } from "@/lib/realtime";
import type { Feed, FeedItem, LatLng, Notification } from "@/lib/types";

const PUNE: LatLng = { lat: 18.5204, lng: 73.8567 };
const RADII = [1_000, 5_000, 10_000, 25_000];
const LOCATION_KEY = "openfield.feedLocation";

type Place = { center: LatLng; label: string };
type Filter = "all" | "open" | "progress" | "resolved";
const FILTERS: { id: Filter; label: string; statuses?: string[] }[] = [
  { id: "all", label: "Everything" },
  { id: "open", label: "Needs attention", statuses: ["SUBMITTED", "UNDER_REVIEW", "REOPENED"] },
  { id: "progress", label: "Being fixed", statuses: ["VERIFIED", "RESOLUTION_PENDING"] },
  { id: "resolved", label: "Fixed", statuses: ["RESOLVED"] },
];

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
};

// Remembered between visits (per browser); falls back to central Pune.
const loadPlace = (): Place => {
  try {
    const saved = localStorage.getItem(LOCATION_KEY);
    if (saved) return JSON.parse(saved) as Place;
  } catch {
    // ignore unreadable storage
  }
  return { center: PUNE, label: "central Pune" };
};

export default function HomePage() {
  const user = useRequireUser();
  const [place, setPlace] = useState<Place | null>(null);
  const [radius, setRadius] = useState(5_000);
  const [filter, setFilter] = useState<Filter>("all");
  const [focus, setFocus] = useState<FeedItem | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => setPlace(loadPlace()), []);

  const feed = useApi<Feed>(user && place ? `/feed?lat=${place.center.lat}&lng=${place.center.lng}&radiusMeters=${radius}` : null);
  const notifications = useApi<{ items: Notification[]; unread: number }>(user ? "/notifications?limit=4" : null);
  useRealtime("notification", () => {
    void notifications.reload();
    void feed.reload();
  });

  const items = useMemo(() => {
    const statuses = FILTERS.find((f) => f.id === filter)?.statuses;
    return (feed.data?.items ?? []).filter((item) => !statuses || statuses.includes(item.status));
  }, [feed.data, filter]);

  if (!user || !place) return <Loading />;

  const useMyLocation = () => {
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { center: { lat: position.coords.latitude, lng: position.coords.longitude }, label: "your location" };
        setPlace(next);
        setLocating(false);
        try {
          localStorage.setItem(LOCATION_KEY, JSON.stringify(next));
        } catch {
          // not remembered; still used for this visit
        }
      },
      () => {
        setLocating(false);
        setLocationError("Location is blocked, so the feed shows central Pune.");
      }
    );
  };

  const stats = feed.data?.stats;
  const radiusLabel = radius >= 1000 ? `${radius / 1000} km` : `${radius} m`;

  return (
    <div className="space-y-6">
      {/* Hero: greeting, place, radius and area stats */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-600 p-6 text-white shadow-lg shadow-emerald-900/10 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-teal-300/20 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-emerald-100">
              {greeting()}, {user.name.split(" ")[0]}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">What&apos;s happening near you</h1>
            <p className="mt-2 max-w-xl text-sm text-emerald-50/90">
              Issues reported within {radiusLabel} of {place.label} in the last {feed.data?.days ?? 30} days, and who is fixing them.
            </p>
          </div>
          <LinkButton href="/reports/new" variant="light">
            + Report an issue
          </LinkButton>
        </div>

        <div className="relative mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/25 transition hover:bg-white/25 disabled:opacity-60"
          >
            {locating ? "Finding you…" : "📍 Use my location"}
          </button>
          <span className="mx-1 hidden h-5 w-px bg-white/25 sm:block" />
          {RADII.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRadius(value)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                radius === value ? "bg-white text-emerald-800 shadow-sm" : "bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20"
              }`}
            >
              {value / 1000} km
            </button>
          ))}
        </div>
        {locationError && <p className="relative mt-2 text-xs text-amber-100">{locationError}</p>}

        <div className="relative mt-6 grid grid-cols-3 gap-3">
          {[
            { label: "Need attention", value: stats?.reported, hint: "reported or in review" },
            { label: "Being fixed", value: stats?.inProgress, hint: "verified, teams on it" },
            { label: "Fixed", value: stats?.resolved, hint: "resolved" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/15 backdrop-blur sm:p-4">
              <p className="text-2xl font-semibold sm:text-3xl">{stat.value ?? "–"}</p>
              <p className="text-xs font-medium text-white sm:text-sm">{stat.label}</p>
              <p className="hidden text-xs text-emerald-100/80 sm:block">{stat.hint}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Feed */}
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-3 sm:p-3">
            <OverviewMap
              height={300}
              area={{ center: focus?.location ?? place.center, radiusMeters: focus ? 1_000 : radius }}
              points={(feed.data?.items ?? []).map((item) => ({
                id: item.id,
                label: `${item.title} · ${item.categoryName}`,
                location: item.location,
                color: STATUS_STYLE[item.status].dot,
              }))}
            />
            {focus && (
              <div className="flex items-center justify-between px-1 pt-2 text-xs text-slate-600">
                <span>
                  Showing <span className="font-medium text-slate-900">{focus.title}</span>
                </span>
                <button type="button" onClick={() => setFocus(null)} className="font-medium text-emerald-800 hover:underline">
                  Back to the whole area
                </button>
              </div>
            )}
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Nearby activity</h2>
            <div className="flex gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium transition ${
                    filter === f.id ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {feed.loading && !feed.data ? (
            <Loading />
          ) : items.length > 0 ? (
            <div className="space-y-3">
              {items.map((item) => (
                <FeedCard
                  key={item.id}
                  item={item}
                  onLocate={(target) => {
                    setFocus(target);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              ))}
              {feed.data && feed.data.items.length >= 30 && (
                <p className="text-center text-xs text-slate-500">Showing the 30 most recent. Narrow the radius to see closer activity.</p>
              )}
            </div>
          ) : (
            <Card>
              <Empty icon="🌤">
                <span className="font-medium text-slate-700">
                  {filter === "all" ? `All quiet within ${radiusLabel}` : "Nothing in this category right now"}
                </span>
                <span>Try a larger radius, or be the first to report something.</span>
                <Link href="/reports/new" className="mt-1 font-medium text-emerald-800 hover:underline">
                  Report an issue →
                </Link>
              </Empty>
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <Card title="Your updates" actions={<Link href="/notifications" className="text-sm font-medium text-emerald-800 hover:underline">See all</Link>}>
            {notifications.data?.items.length ? (
              <ul className="space-y-3">
                {notifications.data.items.map((n) => {
                  const href = n.reportId ? `/reports/${n.reportId}` : n.eventId ? `/events/${n.eventId}` : "/notifications";
                  return (
                    <li key={n.id}>
                      <Link href={href} className="flex gap-2.5 rounded-lg p-1 -m-1 hover:bg-slate-50">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-slate-200" : "bg-emerald-600"}`} />
                        <span className="min-w-0">
                          <span className={`block text-sm leading-snug ${n.readAt ? "text-slate-600" : "font-medium text-slate-900"}`}>{n.title}</span>
                          <span className="text-xs text-slate-500">{timeAgo(n.createdAt)}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">You&apos;re all caught up.</p>
            )}
          </Card>

          <Card title="Looking after this area">
            {feed.data?.organizations.length ? (
              <ul className="space-y-2">
                {feed.data.organizations.map((org) => (
                  <li key={org.id} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-emerald-100 to-teal-100 text-sm font-semibold text-emerald-800">
                      {org.name.replace(/^Demo\s+/i, "").slice(0, 1).toUpperCase()}
                    </span>
                    <span className="text-sm font-medium text-slate-800">{org.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No organization covers this spot yet.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">Verified reports here are offered to these organizations.</p>
          </Card>

          <Card title="Events nearby" actions={<Link href="/events" className="text-sm font-medium text-emerald-800 hover:underline">All events</Link>}>
            {feed.data?.events.length ? (
              <ul className="space-y-3">
                {feed.data.events.map((event) => (
                  <li key={event.id}>
                    <Link href={`/events/${event.id}`} className="flex gap-3 rounded-lg p-1 -m-1 hover:bg-slate-50">
                      <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                        <span className="text-[10px] font-semibold uppercase leading-none">
                          {new Date(event.startsAt).toLocaleDateString(undefined, { month: "short" })}
                        </span>
                        <span className="text-base font-bold leading-tight">{new Date(event.startsAt).getDate()}</span>
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-900">{event.title}</span>
                        <span className="block text-xs text-slate-500">
                          {event.hostOrganization.name} · {formatDate(event.startsAt)}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          📍 {event.locationName ? `${event.locationName} · ` : ""}
                          {formatDistance(event.distanceMeters)} away
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No upcoming events in this area.</p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
