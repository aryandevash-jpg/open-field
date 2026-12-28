import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { Toasts } from "@/components/Toasts";
import { AuthProvider } from "@/lib/auth";
import { RealtimeProvider } from "@/lib/realtime";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["report local issues", "civic issues", "pothole reporting", "community cleanup", "neighbourhood", "volunteer events", "NGO coordination"],
  openGraph: { type: "website", siteName: SITE_NAME, title: SITE_TITLE, description: SITE_DESCRIPTION, url: "/", locale: "en_IN" },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  // App pages need a login and say nothing useful to a crawler; the public
  // pages opt back in.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#047857" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen font-sans text-slate-900 antialiased" suppressHydrationWarning>
        <AuthProvider>
          <RealtimeProvider>
            <Toasts />
            <AppShell>{children}</AppShell>
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
