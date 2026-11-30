import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { AuthProvider } from "@/lib/auth";
import { RealtimeProvider } from "@/lib/realtime";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "OpenField",
  description: "Report local issues and coordinate the organizations that fix them.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen font-sans text-slate-900 antialiased">
        <AuthProvider>
          <RealtimeProvider>
            <Nav />
            <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
