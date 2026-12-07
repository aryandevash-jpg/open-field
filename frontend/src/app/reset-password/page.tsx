"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, ErrorText, Field, Input, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/hooks";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const { reload } = useAuth();
  const { busy, error, run, setError } = useAction();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);

  if (!token) return <ErrorText>This page needs the link from your reset email.</ErrorText>;
  if (done) {
    return (
      <Card>
        <p className="text-sm text-slate-700">Your password was changed and every device was signed out.</p>
        <Link href="/login" className="mt-3 inline-block text-sm font-medium text-emerald-800 hover:underline">
          Sign in with your new password →
        </Link>
      </Card>
    );
  }
  return (
    <Card>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (password !== confirm) {
            setError("The passwords do not match.");
            return;
          }
          void run(async () => {
            await api("POST", "/auth/reset-password", { token, newPassword: password });
            await reload();
            setDone(true);
          });
        }}
      >
        <Field label="New password" hint="At least 8 characters.">
          <Input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Repeat new password">
          <Input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="w-full">
          Set new password
        </Button>
      </form>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto mt-10 max-w-sm">
      <h1 className="mb-5 text-2xl font-semibold">Choose a new password</h1>
      <Suspense fallback={<Loading />}>
        <ResetForm />
      </Suspense>
    </div>
  );
}
