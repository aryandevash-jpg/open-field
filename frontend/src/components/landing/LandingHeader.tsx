"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#nearby", label: "Near you" },
  { href: "#how-it-works", label: "How it works" },
];

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`flex items-center gap-2 text-lg font-bold tracking-tight ${light ? "text-white" : "text-slate-900"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG */}
      <img src="/logo.svg" alt="" width={36} height={36} className="h-9 w-9 rounded-xl shadow-md shadow-emerald-700/30" />
      Open<span className={`-ml-2 ${light ? "text-emerald-300" : "text-emerald-700"}`}>Field</span>
    </span>
  );
}

// Glass header that turns solid once the page scrolls. Both signed-out and
// signed-in visitors can view the home page; signed-in visitors get links to
// their feed and sign-out.
export function LandingHeader() {
  const { user, logout } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-[1100] transition-all ${scrolled || open ? "bg-white/85 shadow-sm shadow-slate-900/5 backdrop-blur-lg" : "bg-transparent"}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5">
        <Link href="/" aria-label="OpenField home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="rounded-full px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => void logout()}
                className="hidden rounded-full px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-900/5 sm:inline-block"
              >
                Sign out
              </button>
              <Link
                href="/feed"
                className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-emerald-700"
              >
                Go to feed
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="hidden rounded-full px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-900/5 sm:inline-block">
                Log in
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-emerald-700"
              >
                Get started
              </Link>
            </>
          )}
          <button
            type="button"
            className="rounded-full p-2 text-slate-700 hover:bg-slate-900/5 md:hidden"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <nav aria-label="Mobile" className="flex flex-col gap-1 border-t border-slate-200 px-5 py-3 md:hidden">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-100">
              {link.label}
            </a>
          ))}
          {user ? (
            <>
              <Link href="/feed" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-100">
                Go to feed
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void logout();
                }}
                className="rounded-xl px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-100"
              >
                Sign out
              </button>
            </>
          ) : (
            <Link href="/login" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-100">
              Log in
            </Link>
          )}
        </nav>
      )}
    </header>
  );
}
