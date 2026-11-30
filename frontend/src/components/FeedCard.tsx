"use client";

import Link from "next/link";
import { Badge } from "@/components/ui";
import { formatDistance, timeAgo } from "@/lib/hooks";
import type { FeedItem, ReportStatus } from "@/lib/types";

// Colour + icon per status, shared by the feed cards and map markers.
export const STATUS_STYLE: Record<ReportStatus, { icon: string; ring: string; dot: string }> = {
  SUBMITTED: { icon: "📍", ring: "bg-amber-50 text-amber-700", dot: "#d97706" },
  UNDER_REVIEW: { icon: "🔎", ring: "bg-amber-50 text-amber-700", dot: "#d97706" },
  REOPENED: { icon: "↺", ring: "bg-orange-50 text-orange-700", dot: "#ea580c" },
  VERIFIED: { icon: "✓", ring: "bg-sky-50 text-sky-700", dot: "#2563eb" },
  RESOLUTION_PENDING: { icon: "🛠", ring: "bg-violet-50 text-violet-700", dot: "#7c3aed" },
  RESOLVED: { icon: "🌿", ring: "bg-emerald-50 text-emerald-700", dot: "#047857" },
  REJECTED: { icon: "✕", ring: "bg-slate-100 text-slate-500", dot: "#64748b" },
  DUPLICATE: { icon: "⧉", ring: "bg-slate-100 text-slate-500", dot: "#64748b" },
};

// What the latest history entry means for a neighbour reading the feed.
const ACTIVITY: Record<string, string> = {
  SUBMITTED: "New report",
  START_REVIEW: "A reviewer is checking it",
  VERIFY: "Verified and shared with local organizations",
  REQUEST_INFORMATION: "Reviewer asked the reporter for more details",
  ASSIGNMENT_COMPLETED: "Work done, waiting for sign-off",
  RESOLVE: "Fixed and signed off",
  RETURN_TO_VERIFIED: "Sent back for more work",
  REOPEN: "Reopened: the problem came back",
};

export function FeedCard({ item, onLocate }: { item: FeedItem; onLocate: (item: FeedItem) => void }) {
  const style = STATUS_STYLE[item.status];
  const activity = item.lastAction ? (ACTIVITY[item.lastAction] ?? "Updated") : "Updated";
  const working =
    item.workingOrganization && (item.status === "VERIFIED" || item.status === "RESOLUTION_PENDING")
      ? `${item.workingOrganization} is on it`
      : item.workingOrganization && item.status === "RESOLVED"
        ? `Fixed by ${item.workingOrganization}`
        : null;

  return (
    <article className="group flex gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-200/60 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg ${style.ring}`} aria-hidden>
        {style.icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug text-slate-900">
            {item.canView ? (
              <Link href={`/reports/${item.id}`} className="hover:text-emerald-800 hover:underline">
                {item.title}
              </Link>
            ) : (
              item.title
            )}
          </h3>
          <Badge status={item.status} />
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {activity}
          {working && <span className="font-medium text-slate-800"> · {working}</span>}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">{item.categoryName}</span>
          <span>{formatDistance(item.distanceMeters)} away</span>
          <span>{timeAgo(item.lastActionAt ?? item.updatedAt)}</span>
          {item.isMine && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">Your report</span>}
          <button type="button" onClick={() => onLocate(item)} className="ml-auto font-medium text-emerald-800 hover:underline">
            Show on map
          </button>
          {item.canView && (
            <Link href={`/reports/${item.id}`} className="font-medium text-emerald-800 hover:underline">
              Open →
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
