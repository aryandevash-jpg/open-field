"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, ErrorText, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";

export default function ForgotPasswordPage() {
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <div className="mx-auto mt-10 max-w-sm">
      <h1 className="mb-1 text-2xl font-semibold">Reset your password</h1>
      <p className="mb-5 text-sm text-slate-600">We&apos;ll email you a link to choose a new one. It works for one hour.</p>
      <Card>
        {sent ? (
          <p className="text-sm text-slate-700">
            If <span className="font-medium">{email}</span> has an OpenField account, a reset link is on its way. Check your inbox (and spam folder).
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                await api("POST", "/auth/forgot-password", { email });
                setSent(true);
              });
            }}
          >
            <Field label="Email">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Sending…" : "Send reset link"}
            </Button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="font-medium text-emerald-800 hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
