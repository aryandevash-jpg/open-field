"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useRealtime } from "@/lib/realtime";

export function Nav() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  // Unread count: loaded on navigation (pages mark notifications read) and
  // whenever a notification is pushed over the socket.
  const loadUnread = useCallback(() => {
    if (!user) return;
    api<{ unread: number }>("GET", "/notifications?limit=1")
      .then((data) => setUnread(data.unread))
      .catch(() => undefined);
  }, [user]);
  useEffect(loadUnread, [loadUnread, pathname]);
  useRealtime("notification", loadUnread);

  if (!user) return null;

  const links = [
    { href: "/", label: "Home" },
    { href: "/reports", label: user.isPlatformAdmin ? "Review queue" : "My reports" },
    { href: "/organizations", label: "Organizations" },
    { href: "/events", label: "Events" },
    ...(user.isPlatformAdmin ? [{ href: "/categories", label: "Categories" }] : []),
  ];
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-[1100] border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-600 to-teal-500 text-base text-white shadow-sm">🌱</span>
          Open<span className="-ml-2 text-emerald-700">Field</span>
        </Link>
        <nav className={`${open ? "flex" : "hidden"} absolute left-0 right-0 top-14 z-[1000] flex-col gap-1 border-b border-slate-200 bg-white p-3 md:static md:flex md:flex-row md:border-0 md:p-0`}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className={`rounded-full px-3.5 py-1.5 text-sm transition ${isActive(link.href) ? "bg-emerald-50 font-medium text-emerald-800 ring-1 ring-emerald-100" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
            >
              {link.label}
            </Link>
          ))}
          {/* Header buttons that are hidden on small screens live in the menu instead. */}
          <Link href="/reports/new" onClick={() => setOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-slate-100 sm:hidden">
            Report an issue
          </Link>
          <button
            onClick={() => {
              setOpen(false);
              logout();
              router.push("/login");
            }}
            className="rounded-md px-3 py-1.5 text-left text-sm text-slate-600 hover:bg-slate-100 md:hidden"
          >
            Sign out
          </button>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/reports/new" className="hidden rounded-full bg-emerald-700 px-4 py-1.5 text-sm font-medium text-white shadow-sm shadow-emerald-900/10 transition hover:bg-emerald-800 sm:inline-block">
            + Report an issue
          </Link>
          <Link href="/notifications" className="relative rounded-full px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100" aria-label="Notifications">
            🔔
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>
            )}
          </Link>
          <button
            onClick={() => {
              logout();
              router.push("/login");
            }}
            className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm text-slate-600 hover:bg-slate-100 md:inline-flex"
            title={`Signed in as ${user.email}. Click to sign out.`}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            Sign out
          </button>
          <button className="rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            ☰
          </button>
        </div>
      </div>
    </header>
  );
}
