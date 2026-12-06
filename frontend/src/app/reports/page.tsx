"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { OverviewMap } from "@/components/maps";
import { ReportList } from "@/components/ReportList";
import { Button, Card, LinkButton, Loading, PageHeader, Select } from "@/components/ui";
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

export default function ReportsPage() {
  const user = useRequireUser();
  const router = useRouter();
  // Verifiers start on the work that needs them: new submissions.
  const [status, setStatus] = useState<string>(user?.isPlatformAdmin ? "SUBMITTED" : "");
  const query = `/reports?limit=25${status ? `&status=${status}` : ""}`;
  const paged = usePaged<Report>(user ? query : null);
  const reports = { ...paged, data: paged.data?.items ?? null };

  if (!user) return <Loading />;

  return (
    <>
      <PageHeader
        title={user.isPlatformAdmin ? "Review queue" : "My reports"}
        subtitle={user.isPlatformAdmin ? "All reports on the platform. Filter by status to find work to review." : "Reports you have submitted."}
        actions={<LinkButton href="/reports/new">Report an issue</LinkButton>}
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
        title={reports.data ? `${reports.data.length}${paged.hasMore ? "+" : ""} report${reports.data.length === 1 ? "" : "s"}` : "Reports"}
      >
        {reports.data ? (
          <>
            {reports.data.length > 0 && (
              <div className="mb-3">
                <OverviewMap height={280} points={reports.data.map((r) => ({
                    id: r.id,
                    label: `${r.title} · ${r.status.replaceAll("_", " ").toLowerCase()}`,
                    location: r.location,
                    color: STATUS_COLORS[r.status],
                    onClick: () => router.push(`/reports/${r.id}`),
                  }))} />
              </div>
            )}
            <ReportList reports={reports.data} empty="No reports match." />
            {paged.hasMore && (
              <div className="mt-3 text-center">
                <Button variant="secondary" disabled={paged.loading} onClick={() => void paged.loadMore()}>
                  {paged.loading ? "Loading…" : "Load more"}
                </Button>
              </div>
            )}
          </>
        ) : (
          <Loading />
        )}
      </Card>
    </>
  );
}
