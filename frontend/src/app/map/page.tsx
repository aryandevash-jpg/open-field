"use client";

import { useState } from "react";
import { OverviewMap } from "@/components/maps";
import { Card, Loading, PageHeader, Select } from "@/components/ui";
import { useRequireUser } from "@/lib/auth";
import { usePaged } from "@/lib/hooks";
import type { Report, ReportStatus } from "@/lib/types";

const STATUSES: ReportStatus[] = ["SUBMITTED", "UNDER_REVIEW", "VERIFIED", "RESOLUTION_PENDING", "RESOLVED", "REOPENED", "REJECTED", "DUPLICATE"];

// Map marker colours: open work warm, finished green, closed grey.
const STATUS_COLORS: Record<ReportStatus, string> = {
  SUBMITTED: "#d97706",
  UNDER_REVIEW: "#d97706",
  REOPENED: "#dc2626",
  VERIFIED: "#2563eb",
  RESOLUTION_PENDING: "#7c3aed",
  RESOLVED: "#047857",
  REJECTED: "#64748b",
  DUPLICATE: "#64748b",
};

// A dedicated map page: the same report list as /reports, but shown as map
// markers coloured by status, with a status filter.
export default function MapPage() {
  const user = useRequireUser();
  const [status, setStatus] = useState<string>("");
  const query = `/reports?limit=25${status ? `&status=${status}` : ""}`;
  const paged = usePaged<Report>(user ? query : null);
  const reports = paged.data?.items ?? null;

  if (!user) return <Loading />;

  return (
    <>
      <PageHeader
        title="Map"
        subtitle="Your reports as map markers, coloured by status. Filter by status to change the set."
      />
      <Card
        actions={
          <div className="w-52">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ").toLowerCase()}
                </option>
              ))}
            </Select>
          </div>
        }
        title={reports ? `${reports.length} report${reports.length === 1 ? "" : "s"}` : "Reports"}
      >
        {reports ? (
          reports.length > 0 ? (
            <OverviewMap
              height={420}
              points={reports.map((r) => ({
                id: r.id,
                label: `${r.title} · ${r.status.replaceAll("_", " ").toLowerCase()}`,
                location: r.location,
                color: STATUS_COLORS[r.status],
              }))}
            />
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">No reports match.</p>
          )
        ) : (
          <Loading />
        )}
      </Card>
    </>
  );
}
