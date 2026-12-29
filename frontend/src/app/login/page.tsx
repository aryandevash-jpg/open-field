"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthInput, AuthShell, PasswordInput } from "@/components/auth/AuthShell";
import { ErrorText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/hooks";
import { nextPath, queryParam } from "@/lib/next-path";

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (user) router.replace(nextPath());
  }, [user, router]);

  // Links from an invitation fill in the invited address (and keep `next`
  // when switching between log in and sign up).
  const [carry, setCarry] = useState("");
  useEffect(() => {
    setCarry(window.location.search);
    const prefill = queryParam("email");
    if (prefill) setEmail(prefill);
  }, []);

  return (
    <AuthShell
      mode="login"
      title="Welcome back"
      subtitle="Sign in to track your reports, follow nearby issues, and coordinate local fixes."
      footer={
        <>
          New to OpenField?{" "}
          <Link href={`/register${carry}`} className="font-semibold text-emerald-700 underline-offset-4 hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => login(email, password));
        }}
      >
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Email</span>
          <AuthInput
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>

        <div className="block text-sm">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="font-medium text-slate-700">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs font-semibold text-emerald-700 hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            placeholder="Enter your password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <ErrorText>{error}</ErrorText>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-lg shadow-emerald-700/20 transition hover:-translate-y-0.5 hover:bg-emerald-800 disabled:translate-y-0 disabled:bg-emerald-700/60"
        >
          {busy ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-200/70 border-t-white" aria-hidden />
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <span aria-hidden>→</span>
            </>
          )}
        </button>
        <p className="text-center text-xs text-slate-500">
          Just want to flag a problem?{" "}
          <Link href="/reports/guest" className="font-semibold text-emerald-700 hover:underline">
            Report an issue as a guest
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
