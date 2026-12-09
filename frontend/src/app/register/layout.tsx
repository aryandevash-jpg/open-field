import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Join OpenField free: report local issues, join community events and coordinate the organizations that fix them.",
  alternates: { canonical: "/register" },
  robots: { index: true, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
