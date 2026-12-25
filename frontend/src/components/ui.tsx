"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import type { AssignmentStatus, ReportStatus } from "@/lib/types";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-emerald-700 text-white shadow-sm shadow-emerald-900/10 hover:bg-emerald-800 disabled:bg-emerald-700/50",
    secondary: "bg-white text-slate-800 border border-slate-300 shadow-sm hover:bg-slate-50 disabled:opacity-50",
    danger: "bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:opacity-50",
    ghost: "text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-50",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${styles} ${className}`}
      {...props}
    />
  );
}

export function Card({ title, actions, children, className = "" }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-200/60 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600";

export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => <input className={inputClass} {...props} />;
export const Textarea = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={inputClass} rows={3} {...props} />;
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select className={inputClass} {...props} />;

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{children}</p>;
}

export function Empty({ children, icon }: { children: ReactNode; icon?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-slate-500">
      {icon && <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-xl">{icon}</span>}
      {children}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" />
      Loading…
    </div>
  );
}

const statusColors: Record<string, string> = {
  SUBMITTED: "bg-slate-100 text-slate-700",
  UNDER_REVIEW: "bg-amber-100 text-amber-800",
  VERIFIED: "bg-sky-100 text-sky-800",
  RESOLUTION_PENDING: "bg-violet-100 text-violet-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  REOPENED: "bg-orange-100 text-orange-800",
  REJECTED: "bg-red-100 text-red-800",
  DUPLICATE: "bg-zinc-200 text-zinc-700",
  CLAIMED: "bg-sky-100 text-sky-800",
  IN_PROGRESS: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  EXPIRED: "bg-zinc-200 text-zinc-700",
  CANCELLED: "bg-zinc-200 text-zinc-700",
  DRAFT: "bg-amber-100 text-amber-800",
  REMOVED: "bg-zinc-200 text-zinc-700",
  WITHDRAWN: "bg-zinc-200 text-zinc-700",
  OWNER: "bg-emerald-100 text-emerald-800",
  ADMIN: "bg-sky-100 text-sky-800",
  COORDINATOR: "bg-violet-100 text-violet-800",
  MEMBER: "bg-slate-100 text-slate-700",
  TRANSFERRED: "bg-zinc-200 text-zinc-700",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  INVITED: "bg-amber-100 text-amber-800",
  ACCEPTED: "bg-emerald-100 text-emerald-800",
  DECLINED: "bg-red-100 text-red-800",
  REVOKED: "bg-zinc-200 text-zinc-700",
};

export function Badge({ status }: { status: ReportStatus | AssignmentStatus | string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[status] ?? "bg-slate-100 text-slate-700"}`}>
      {status.replaceAll("_", " ").toLowerCase()}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function LinkButton({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "light" }) {
  const styles =
    variant === "primary"
      ? "bg-emerald-700 text-white shadow-sm shadow-emerald-900/10 hover:bg-emerald-800"
      : "bg-white text-emerald-800 shadow-sm hover:bg-emerald-50";
  return (
    <Link href={href} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${styles}`}>
      {children}
    </Link>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
            value === tab.id ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
