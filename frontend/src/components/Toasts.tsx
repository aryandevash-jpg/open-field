"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import type { Notification } from "@/lib/types";

// Shows the newest unread notifications as toasts, for the live socket
// updates. Each toast auto-dismisses after 5 seconds.
const TOAST_MS = 5_000;

export function Toasts() {
  const { user } = useAuth();
  const seen = useRef(new Set<string>());
  const [toasts, setToasts] = useState<Notification[]>([]);
  const path = user ? "/notifications?limit=10&unreadOnly=true" : null;
  const { data } = useApi<{ items: Notification[]; unread: number }>(path);

  useEffect(() => {
    const items = data?.items ?? [];
    for (const item of items) {
      if (!seen.current.has(item.id)) {
        seen.current.add(item.id);
        setToasts((prev) => [...prev, item]);
      }
    }
  }, [data]);

  // Auto-dismiss.
  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((toast) => setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== toast.id)), TOAST_MS));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[1200] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto rounded-2xl bg-slate-900 p-4 text-left text-white shadow-xl ring-1 ring-slate-700">
          <p className="text-sm font-semibold">{toast.title}</p>
          {toast.reportId && (
            <Link href={`/reports/${toast.reportId}`} className="mt-1 block text-xs font-medium text-emerald-300 hover:underline">
              Open the related report →
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
