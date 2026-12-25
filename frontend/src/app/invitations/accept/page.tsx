"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, ErrorText, Loading } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, useAction } from "@/lib/hooks";
import { queryParam } from "@/lib/next-path";
import type { InvitationPreview } from "@/lib/types";

// Where the invitation email links to. Shows who invited you, then sends you
// to sign up or log in with the invited address, and back here to accept.
export default function AcceptInvitationPage() {
  const { user, loading, logout, reload } = useAuth();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [token, setToken] = useState<string | null>(null);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const value = queryParam("token") ?? "";
    setToken(value);
    api<InvitationPreview>("POST", "/invitations/preview", { token: value })
      .then(setPreview)
      .catch((err: unknown) => setProblem(errorMessage(err)));
  }, []);

  if (problem) {
    return (
      <Shell>
        <ErrorText>{problem}</ErrorText>
        <p className="mt-2 text-sm text-slate-600">Ask the organization to send you a new invitation.</p>
      </Shell>
    );
  }
  if (!preview || !token || loading) return <Loading />;

  const back = `/invitations/accept?token=${encodeURIComponent(token)}`;
  const authLink = (page: "login" | "register") => `/${page}?next=${encodeURIComponent(back)}&email=${encodeURIComponent(preview.email)}`;
  const wrongAccount = user && user.email.toLowerCase() !== preview.email;

  return (
    <Shell>
      <p className="text-sm text-slate-600">
        <span className="font-medium text-slate-900">{preview.invitedBy}</span> invited you to join
      </p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{preview.organization.name}</p>
      <p className="mt-1 text-sm text-slate-600">
        as {preview.role.toLowerCase()} · for {preview.email} · expires {formatDate(preview.expiresAt)}
      </p>

      <div className="mt-6 space-y-3">
        {!user ? (
          <div className="flex flex-wrap gap-2">
            <Link href={authLink(preview.accountExists ? "login" : "register")} className="rounded-full bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800">
              {preview.accountExists ? "Log in to accept" : "Create account to accept"}
            </Link>
            <Link href={authLink(preview.accountExists ? "register" : "login")} className="rounded-full px-5 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
              {preview.accountExists ? "Create account instead" : "I already have an account"}
            </Link>
          </div>
        ) : wrongAccount ? (
          <>
            <p className="text-sm text-amber-800">
              You&apos;re signed in as {user.email}, but this invitation is for {preview.email}.
            </p>
            <Button variant="secondary" onClick={() => void logout()}>
              Sign out and switch account
            </Button>
          </>
        ) : (
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api("POST", "/invitations/accept", { token });
                await reload();
                router.push(`/organizations/${preview.organization.id}`);
              })
            }
          >
            Accept invitation
          </Button>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto mt-10 max-w-md">
      <h1 className="mb-4 text-sm font-semibold uppercase tracking-wide text-emerald-700">Invitation</h1>
      <Card>{children}</Card>
    </div>
  );
}
