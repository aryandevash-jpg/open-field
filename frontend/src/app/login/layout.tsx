import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to OpenField to report issues, follow fixes and organize events in your neighbourhood.",
  alternates: { canonical: "/login" },
  robots: { index: true, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
