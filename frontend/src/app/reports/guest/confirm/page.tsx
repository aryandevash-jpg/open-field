"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Card, ErrorText, Loading, PageHeader } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type PublishedReport = { id: string; title: string; status: string; createdAt: string };

function ConfirmGuestReport() {
  const params = useSearchParams();
  const token = params.get("token");
  const calledRef = useRef(false);
  const [report, setReport] = useState<PublishedReport | null>(null);
  const [error, setError] = useState<string | null>(token ? null : "Missing confirmation token.");

  useEffect(() => {
    if (!token || calledRef.current) return;
    calledRef.current = true;
    api<PublishedReport>("POST", "/reports/guest/confirm", { token })
      .then((data) => setReport(data))
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  if (!report && !error) return <Loading />;

  return (
    <>
      <PageHeader
        title={report ? "Report published" : "Could not confirm report"}
        subtitle={
          report
            ? "Thank you — your report is now waiting for verification."
            : "This confirmation link could not be used."
        }
      />
      <Card>
        {report ? (
          <div className="space-y-2 text-sm text-slate-700">
            <p>
              <span className="font-medium">{report.title}</span> has been submitted for review. We will email you when
              its status changes.
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <Link href="/" className="font-medium text-emerald-700 hover:underline">
                Back to home
              </Link>
              <Link href="/reports/guest" className="font-medium text-slate-600 hover:underline">
                Report another issue
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <ErrorText>{error}</ErrorText>
            <p className="text-sm text-slate-600">
              Links expire after 24 hours and can only be used once. If needed, you can submit your report again.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link href="/reports/guest" className="text-sm font-medium text-emerald-700 hover:underline">
                Submit a new guest report
              </Link>
              <Link href="/" className="text-sm font-medium text-slate-600 hover:underline">
                Back to home
              </Link>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

export default function ConfirmGuestReportPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ConfirmGuestReport />
    </Suspense>
  );
}
