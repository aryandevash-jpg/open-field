"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthInput, AuthShell, PasswordInput } from "@/components/auth/AuthShell";
import { ErrorText } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/hooks";
import { nextPath, queryParam } from "@/lib/next-path";

export default function RegisterPage() {
  const { register, user } = useAuth();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  useEffect(() => {
    if (user) router.replace(nextPath());
  }, [user, router]);

  // Links from an invitation fill in the invited address (and keep `next`
  // when switching between log in and sign up).
  const [carry, setCarry] = useState("");
  useEffect(() => {
    setCarry(window.location.search);
    const prefill = queryParam("email");
    if (prefill) setForm((form) => ({ ...form, email: prefill }));
  }, []);

  const passwordReady = form.password.length >= 8;

  return (
    <AuthShell
      mode="register"
      title="Create your account"
      subtitle="Join your neighbours to report local issues, attend events, and see things get fixed."
      footer={
        <>
          Already have an account?{" "}
          <Link href={`/login${carry}`} className="font-semibold text-emerald-700 underline-offset-4 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => register(form.name, form.email, form.password));
        }}
      >
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Full name</span>
          <AuthInput
            autoComplete="name"
            placeholder="Your name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>

        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Email</span>
          <AuthInput
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </label>

        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Password</span>
          <PasswordInput
            autoComplete="new-password"
            placeholder="Create a password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <span className={`mt-1.5 flex items-center gap-1.5 text-xs ${passwordReady ? "text-emerald-700" : "text-slate-500"}`}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className={passwordReady ? "text-emerald-600" : "text-slate-300"}>
              <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M4.3 7.1l1.8 1.8 3.6-3.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            At least 8 characters
          </span>
        </label>

        <ErrorText>{error}</ErrorText>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-lg shadow-emerald-700/20 transition hover:-translate-y-0.5 hover:bg-emerald-800 disabled:translate-y-0 disabled:bg-emerald-700/60"
        >
          {busy ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-200/70 border-t-white" aria-hidden />
              Creating account…
            </>
          ) : (
            <>
              Create free account
              <span aria-hidden>→</span>
            </>
          )}
        </button>
      </form>
    </AuthShell>
  );
}
