"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Card, ErrorText, Loading } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const { user, reload } = useAuth();
  const [result, setResult] = useState<{ email: string; changed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(token ? null : "This page needs the link from your email.");
  const started = useRef(false);

  // Links are single use: confirm once, even if React runs effects twice.
  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api<{ email: string; changed: boolean }>("POST", "/auth/verify-email", { token })
      .then(async (data) => {
        setResult(data);
        await reload();
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [token, reload]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!result) return <Loading />;
  return (
    <Card>
      <p className="text-sm text-slate-700">
        {result.changed ? (
          <>
            Your account now uses <span className="font-medium">{result.email}</span>.
          </>
        ) : (
          <>
            <span className="font-medium">{result.email}</span> is confirmed. Thanks!
          </>
        )}
      </p>
      <Link href={user ? "/" : "/login"} className="mt-3 inline-block text-sm font-medium text-emerald-800 hover:underline">
        {user ? "Go to OpenField →" : "Sign in →"}
      </Link>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="mx-auto mt-10 max-w-sm">
      <h1 className="mb-5 text-2xl font-semibold">Confirm your email</h1>
      <Suspense fallback={<Loading />}>
        <Verify />
      </Suspense>
    </div>
  );
}
