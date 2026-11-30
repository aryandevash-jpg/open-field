"use client";

import Link from "next/link";
import { useApi } from "@/lib/hooks";
import type { LatLng, NearbyReport } from "@/lib/types";
import { Badge } from "./ui";

// Duplicate suggestions: open reports of the same category close to a point.
export function useNearbyReports(location: LatLng | null, categoryId: string, excludeReportId?: string) {
  const path =
    location && categoryId
      ? `/reports/nearby?lat=${location.lat}&lng=${location.lng}&categoryId=${categoryId}${excludeReportId ? `&excludeReportId=${excludeReportId}` : ""}`
      : null;
  return useApi<NearbyReport[]>(path);
}

export function NearbyReportList({
  reports,
  action,
}: {
  reports: NearbyReport[];
  action?: (report: NearbyReport) => React.ReactNode;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {reports.map((report) => (
        <li key={report.id} className="flex items-center justify-between gap-3 py-2 text-sm">
          <div className="min-w-0">
            <Link href={`/reports/${report.id}`} target="_blank" className="font-medium text-slate-900 hover:underline">
              {report.title}
            </Link>
            <p className="text-xs text-slate-500">
              {report.distanceMeters} m away · {new Date(report.createdAt).toLocaleDateString()}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge status={report.status} />
            {action?.(report)}
          </div>
        </li>
      ))}
    </ul>
  );
}
