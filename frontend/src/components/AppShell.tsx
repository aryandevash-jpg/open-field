"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Nav } from "@/components/Nav";

// Public pages draw their own full-width layout; every app page gets the
// signed-in nav and the centred content column.
const FULL_BLEED = new Set(["/", "/login", "/register"]);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (FULL_BLEED.has(pathname)) return <>{children}</>;
  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
    </>
  );
}
