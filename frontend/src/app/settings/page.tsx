"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, ErrorText, Field, Input, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth, useRequireUser } from "@/lib/auth";
import { formatDate, timeAgo, useAction, useApi } from "@/lib/hooks";
import type { Me, Session } from "@/lib/types";

export default function SettingsPage() {
  const user = useRequireUser();
  if (!user) return <Loading />;
  return (
    <>
      <PageHeader title="Account" subtitle={`Member since ${formatDate(user.createdAt)}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileCard user={user} />
        <EmailCard user={user} />
        <PasswordCard />
        <SessionsCard />
      </div>
    </>
  );
}

const Saved = ({ show, children = "Saved" }: { show: boolean; children?: string }) =>
  show ? <span className="text-sm text-emerald-700">{children}</span> : null;

function ProfileCard({ user }: { user: Me }) {
  const { reload } = useAuth();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(user.name);
  const [saved, setSaved] = useState(false);
  return (
    <Card title="Profile">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          void run(async () => {
            await api("PATCH", "/auth/me", { name });
            await reload();
            setSaved(true);
          });
        }}
      >
        <Field label="Name" hint="Shown on your reports, comments and in organizations.">
          <Input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || name.trim() === user.name}>
            Save
          </Button>
          <Saved show={saved} />
        </div>
      </form>
    </Card>
  );
}

function EmailCard({ user }: { user: Me }) {
  const { reload } = useAuth();
  const { busy, error, run } = useAction();
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Card title="Email" actions={<Badge status={user.emailVerifiedAt ? "VERIFIED" : "PENDING"} />}>
      <p className="text-sm text-slate-700">
        <span className="font-medium">{user.email}</span>
        {user.emailVerifiedAt ? ` · verified ${timeAgo(user.emailVerifiedAt)}` : " · not verified yet"}
      </p>
      {!user.emailVerifiedAt && (
        <Button
          variant="secondary"
          className="mt-2"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api("POST", "/auth/me/verification-email");
              setMessage(`We sent a new confirmation link to ${user.email}.`);
            })
          }
        >
          Resend confirmation email
        </Button>
      )}
      <label className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-0.5 accent-emerald-700"
          checked={user.emailNotifications}
          disabled={busy}
          onChange={(event) => {
            const emailNotifications = event.target.checked;
            void run(async () => {
              await api("PATCH", "/auth/me", { emailNotifications });
              await reload();
            });
          }}
        />
        <span>
          Email me when reports I made or follow are verified, taken on or fixed
          <span className="block text-xs text-slate-500">
            {user.emailVerifiedAt ? "In-app notifications stay on either way." : "Emails start once you confirm your address."}
          </span>
        </span>
      </label>
      <form
        className="mt-4 space-y-3 border-t border-slate-100 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api("POST", "/auth/me/email", { newEmail, currentPassword: password });
            setMessage(`Open the link we sent to ${newEmail} to finish the change. Until then you keep using ${user.email}.`);
            setNewEmail("");
            setPassword("");
          });
        }}
      >
        <p className="text-sm font-medium text-slate-700">Change email</p>
        <Field label="New email">
          <Input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
        </Field>
        <Field label="Current password">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}
        <Button type="submit" variant="secondary" disabled={busy}>
          Send confirmation link
        </Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const { busy, error, run, setError } = useAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <Card title="Password">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          if (next !== confirm) {
            setError("The new passwords do not match.");
            return;
          }
          void run(async () => {
            await api("POST", "/auth/me/password", { currentPassword: current, newPassword: next });
            setCurrent("");
            setNext("");
            setConfirm("");
            setSaved(true);
          });
        }}
      >
        <Field label="Current password">
          <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <Input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Repeat new password">
          <Input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            Change password
          </Button>
          <Saved show={saved}>Password changed. Your other devices were signed out.</Saved>
        </div>
      </form>
    </Card>
  );
}

// "Chrome on macOS"-style label from a user agent, good enough to tell devices apart.
const describe = (userAgent: string | null) => {
  if (!userAgent) return "Unknown device";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Firefox\//.test(userAgent) ? "Firefox" : /Chrome\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(userAgent) ? "iOS" : /Android/.test(userAgent) ? "Android" : /Mac OS X/.test(userAgent) ? "macOS" : /Windows/.test(userAgent) ? "Windows" : /Linux/.test(userAgent) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
};

function SessionsCard() {
  const router = useRouter();
  const { reload } = useAuth();
  const sessions = useApi<Session[]>("/auth/sessions");
  const { busy, error, run } = useAction();
  return (
    <Card title="Signed-in devices">
      {!sessions.data ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-slate-100">
          {sessions.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span>
                <span className="font-medium text-slate-900">{describe(s.userAgent)}</span>
                {s.current && <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">this device</span>}
                <span className="block text-xs text-slate-500">
                  Signed in {formatDate(s.signedInAt)} · active {timeAgo(s.lastActiveAt)}
                </span>
              </span>
              {!s.current && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api("DELETE", `/auth/sessions/${s.id}`);
                      await sessions.reload();
                    })
                  }
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="mt-3 border-t border-slate-100 pt-3">
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            if (!confirm("Sign out on every device, including this one?")) return;
            void run(async () => {
              await api("POST", "/auth/sessions/revoke-all");
              await reload();
              router.push("/login");
            });
          }}
        >
          Sign out everywhere
        </Button>
        <p className="mt-1 text-xs text-slate-500">Use this if you lost a device or think someone else has your password.</p>
      </div>
    </Card>
  );
}
