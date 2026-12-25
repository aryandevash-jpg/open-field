import { LandingHeader } from "@/components/landing/LandingHeader";
import { NearbyExplorer } from "@/components/landing/NearbyExplorer";
import { SITE_TITLE } from "@/lib/site";

// Public "nearby" page: the same live neighbourhood view as the landing
// page's #nearby section, as its own indexable URL.

export const metadata = {
  title: { absolute: SITE_TITLE },
  robots: { index: true, follow: true },
};

export default function NearbyPage() {
  return (
    <div className="overflow-x-clip bg-white">
      <LandingHeader />
      <main>
        <section aria-labelledby="nearby-title" className="relative isolate pt-28 sm:pt-32">
          <div className="mx-auto max-w-7xl px-5 pb-10 text-center">
            <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-100">
              Public
            </p>
            <h1 id="nearby-page-title" className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              See what is happening near you
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-600">
              A live map of nearby reports for visitors without an account. Sign in to see your own feed.
            </p>
          </div>
        </section>
        {/* Nearby, no login — same dark panel as the landing page */}
        <section id="nearby" aria-labelledby="nearby-title" className="scroll-mt-16 px-3 sm:px-5">
          <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] bg-slate-950 px-5 py-14 text-white sm:px-10 lg:px-14 lg:py-20">
            <div aria-hidden className="absolute -right-24 -top-24 -z-10 h-96 w-96 rounded-full bg-emerald-500/30 blur-3xl" />
            <div aria-hidden className="absolute -bottom-32 -left-20 -z-10 h-96 w-96 rounded-full bg-teal-400/20 blur-3xl" />
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-300">No account needed</p>
                <h2 id="nearby-title" className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
                  What&apos;s happening near you?
                </h2>
              </div>
              <p className="max-w-xs text-emerald-100/70">Live from the last 30 days. Locations are rounded for privacy.</p>
            </div>
            <NearbyExplorer />
          </div>
        </section>
      </main>
    </div>
  );
}
