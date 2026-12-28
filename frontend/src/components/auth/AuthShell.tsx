"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Logo } from "@/components/landing/LandingHeader";

type AuthMode = "login" | "register";

const SHOWCASE: Record<
  AuthMode,
  {
    eyebrow: string;
    heading: ReactNode;
    description: string;
    image: string;
    alt: string;
    highlights: string[];
  }
> = {
  login: {
    eyebrow: "Live in your neighbourhood",
    heading: (
      <>
        Your street is
        <br />
        <span className="text-emerald-300">moving forward.</span>
      </>
    ),
    description: "Check on issues you reported, follow local fixes in real time, and join upcoming community drives.",
    image: "/illustrations/hero-neighbourhood-map.svg",
    alt: "A neighbourhood map showing a reported pothole, a streetlight being fixed, a resolved issue and a cleanup event",
    highlights: ["Live issue updates", "Verified local teams", "Community events"],
  },
  register: {
    eyebrow: "Free forever · Takes 30 seconds",
    heading: (
      <>
        Spot it. Report it.
        <br />
        <span className="text-emerald-300">See it fixed.</span>
      </>
    ),
    description: "One live map connecting neighbours, volunteers, and the organizations that fix local problems.",
    image: "/illustrations/neighbours-together.svg",
    alt: "Neighbours standing together in front of their city skyline",
    highlights: [
      "Report issues with photos and map pins",
      "Track every update from spotted to fixed",
      "Join cleanups or coordinate your team",
    ],
  },
};

export const authInputClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20";

export function AuthInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${authInputClass} ${className}`} {...props} />;
}

export function PasswordInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={`${authInputClass} pr-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-slate-400 transition hover:text-slate-700"
      >
        {visible ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M10.7 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a18.2 18.2 0 0 1-3.2 4.3" />
            <path d="M6.6 6.6A17.7 17.7 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 5.4-1.5" />
            <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
            <path d="m2 2 20 20" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

export function AuthShell({
  mode,
  title,
  subtitle,
  children,
  footer,
}: {
  mode: AuthMode;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const showcase = SHOWCASE[mode];

  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1.08fr_1fr]">
      {/* Brand showcase panel */}
      <aside className="relative isolate hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-emerald-800 via-emerald-900 to-slate-950 p-10 text-white lg:flex xl:p-14">
        <div aria-hidden className="dot-grid-light absolute inset-0 -z-10 opacity-25" />
        <div aria-hidden className="absolute -left-24 -top-24 -z-10 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-28 right-0 -z-10 h-96 w-96 rounded-full bg-teal-300/15 blur-3xl" />

        <Link href="/" aria-label="OpenField home" className="w-fit transition hover:opacity-90">
          <Logo light />
        </Link>

        <div className="my-auto py-8">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-emerald-100 ring-1 ring-white/15 backdrop-blur">
            <span className="relative flex h-2 w-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
            </span>
            {showcase.eyebrow}
          </p>

          <h2 className="mt-5 text-4xl font-extrabold leading-[1.06] tracking-tight xl:text-5xl">
            {showcase.heading}
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-emerald-100/80">
            {showcase.description}
          </p>

          <div className="mt-8 overflow-hidden rounded-3xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
            <Image
              src={showcase.image}
              alt={showcase.alt}
              width={640}
              height={mode === "login" ? 560 : 400}
              priority
              className="mx-auto h-auto max-h-64 w-full object-contain drop-shadow-2xl xl:max-h-72"
            />
          </div>

          <ul className="mt-6 flex flex-wrap gap-2.5">
            {showcase.highlights.map((item) => (
              <li
                key={item}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-emerald-50 ring-1 ring-white/15"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="shrink-0 text-emerald-300">
                  <path d="M3 7.5l2.5 2.5L11 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-emerald-100/60">OpenField · Neighbourhoods, fixed together.</p>
      </aside>

      {/* Form panel */}
      <div className="relative flex flex-col px-5 py-6 sm:px-10 sm:py-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgb(167_243_208/0.35),transparent_70%)]"
        />

        <div className="relative flex items-center justify-between gap-4">
          <Link href="/" aria-label="OpenField home" className="lg:hidden">
            <Logo />
          </Link>
          <Link
            href="/"
            className="group inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200/90 transition hover:text-emerald-800 hover:ring-emerald-300 lg:ml-auto"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="transition group-hover:-translate-x-0.5"
            >
              <path d="M13 8H3m4-4L3 8l4 4" />
            </svg>
            Back to home
          </Link>
        </div>

        <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8 sm:py-10">
          <div className="mb-7">
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{subtitle}</p>
          </div>

          <div className="rounded-3xl bg-white p-6 shadow-xl shadow-slate-900/[0.06] ring-1 ring-slate-200/80 sm:p-8">
            {children}
          </div>

          <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>
        </main>
      </div>
    </div>
  );
}
