import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LandingHeader, Logo } from "@/components/landing/LandingHeader";
import { NearbyExplorer } from "@/components/landing/NearbyExplorer";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

// Public landing page. Rendered on the server so crawlers get every heading,
// image and link; only the header and the nearby explorer are client code.

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

const CATEGORIES = [
  ["🕳️", "Potholes"],
  ["💡", "Streetlights"],
  ["🗑️", "Garbage"],
  ["💧", "Water leaks"],
  ["🌳", "Fallen trees"],
  ["🚧", "Broken footpaths"],
  ["🚦", "Signals"],
  ["🐾", "Stray animals"],
  ["🚰", "Drainage"],
  ["🪧", "Damaged signs"],
];

const FEATURES = [
  {
    id: "report",
    eyebrow: "Report",
    title: "Report an issue in 30 seconds.",
    text: "Snap a photo, drop a pin, done. Follow it live until it's fixed.",
    chips: ["Photo evidence", "Duplicate check", "Live status"],
    image: "/illustrations/report-an-issue.svg",
    alt: "A phone reporting a pothole with a photo, a category and a pinned map location",
    tint: "from-amber-100 to-orange-50",
    accent: "text-amber-700 bg-amber-100",
  },
  {
    id: "events",
    eyebrow: "Events",
    title: "Rally your neighbours.",
    text: "Host cleanups and drives. Volunteers join in a tap.",
    chips: ["Drafts and publishing", "Volunteer approvals", "Linked reports"],
    image: "/illustrations/community-events.svg",
    alt: "A community cleanup event card for Saturday the 14th with volunteers who have joined",
    tint: "from-emerald-100 to-teal-50",
    accent: "text-emerald-700 bg-emerald-100",
  },
  {
    id: "organizations",
    eyebrow: "Organizations",
    title: "Run your team, not spreadsheets.",
    text: "Map your service area, claim issues and hand them to the right team.",
    chips: ["Service areas", "Roles and teams", "Collaborations"],
    image: "/illustrations/organization-teams.svg",
    alt: "An organization with Roads, Parks and Water teams covering a service area on the map",
    tint: "from-sky-100 to-indigo-50",
    accent: "text-sky-700 bg-sky-100",
  },
];

const STEPS = [
  { icon: "📸", title: "Spotted", text: "A neighbour reports it", color: "bg-amber-400" },
  { icon: "🔎", title: "Verified", text: "A reviewer confirms it", color: "bg-orange-400" },
  { icon: "🛠️", title: "Claimed", text: "A local team takes it on", color: "bg-sky-400" },
  { icon: "🌿", title: "Fixed", text: "Everyone sees it closed", color: "bg-emerald-400" },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: SITE_NAME, description: SITE_DESCRIPTION, inLanguage: "en" },
    { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/logo.svg` },
    {
      "@type": "WebApplication",
      name: SITE_NAME,
      url: SITE_URL,
      applicationCategory: "LifestyleApplication",
      operatingSystem: "Any",
      offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
      featureList: ["Report local issues with photos and map pins", "Organize community events", "Manage organizations, teams and service areas", "See nearby issues on a live map"],
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="overflow-x-clip bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <LandingHeader />

      <main>
        {/* Hero */}
        <section aria-labelledby="hero-title" className="relative isolate pt-28 sm:pt-32">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 pb-16 lg:grid-cols-[1fr_1.1fr] lg:pb-24">
            <div className="text-center lg:text-left">
              <p className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-100">
                <span className="relative flex h-2 w-2" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                </span>
                Live in your neighbourhood
              </p>
              <h1 id="hero-title" className="mt-6 text-5xl font-extrabold leading-[1.02] tracking-tight text-slate-900 sm:text-6xl xl:text-7xl">
                Spot it.
                <br />
                Report it.
                <br />
                <span className="text-emerald-600">See it fixed.</span>
              </h1>
              <p className="mx-auto mt-6 max-w-md text-lg text-slate-600 lg:mx-0">
                One live map for neighbours, volunteers and the organizations that fix local problems.
              </p>
              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
                <Link
                  href="/register"
                  className="group inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-emerald-700 px-7 py-3.5 font-semibold text-white shadow-xl shadow-emerald-700/25 transition hover:-translate-y-0.5 hover:bg-emerald-800"
                >
                  Get started free
                  <span aria-hidden className="transition group-hover:translate-x-1">→</span>
                </Link>
                <a href="#nearby" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-white px-7 py-3.5 font-semibold text-slate-800 shadow-md ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:ring-emerald-300">
                  <span aria-hidden>📍</span> See issues near you
                </a>
              </div>
              <p className="mt-5 text-sm text-slate-500">
                Already a member?{" "}
                <Link href="/login" className="font-semibold text-emerald-700 underline-offset-4 hover:underline">
                  Log in
                </Link>
              </p>
            </div>

            <div className="relative mx-auto w-full max-w-2xl">
              <Image
                src="/illustrations/hero-neighbourhood-map.svg"
                alt="A neighbourhood map showing a newly reported pothole, a streetlight being fixed, a resolved issue and a riverside cleanup event"
                width={640}
                height={560}
                priority
                className="h-auto w-full drop-shadow-xl"
              />
            </div>
          </div>
        </section>

        {/* Category marquee */}
        <section aria-label="Kinds of issues you can report" className="border-y border-slate-100 bg-slate-50/70 py-5">
          <div className="marquee-mask overflow-hidden">
            <ul className="marquee flex w-max gap-3">
              {[...CATEGORIES, ...CATEGORIES].map(([icon, name], index) => (
                <li
                  key={`${name}-${index}`}
                  aria-hidden={index >= CATEGORIES.length}
                  className="flex items-center gap-2 whitespace-nowrap rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/70"
                >
                  <span aria-hidden>{icon}</span>
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Features */}
        <section id="features" aria-labelledby="features-title" className="scroll-mt-20 py-24">
          <div className="mx-auto max-w-7xl px-5">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">Features</p>
              <h2 id="features-title" className="mt-3 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                Everything your street needs.
              </h2>
            </div>

            <div className="mt-16 space-y-10 lg:space-y-6">
              {FEATURES.map((feature, index) => (
                <article
                  key={feature.id}
                  id={feature.id}
                  aria-labelledby={`${feature.id}-title`}
                  className={`reveal grid items-center gap-8 rounded-[2.5rem] bg-gradient-to-br ${feature.tint} p-6 sm:p-10 lg:grid-cols-2 lg:gap-16 lg:p-14`}
                >
                  <div className={index % 2 === 1 ? "lg:order-2" : ""}>
                    <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${feature.accent}`}>{feature.eyebrow}</span>
                    <h3 id={`${feature.id}-title`} className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                      {feature.title}
                    </h3>
                    <p className="mt-4 max-w-md text-lg text-slate-600">{feature.text}</p>
                    <ul className="mt-6 flex flex-wrap gap-2">
                      {feature.chips.map((chip) => (
                        <li key={chip} className="flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-sm font-medium text-slate-700 shadow-sm">
                          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="text-emerald-600">
                            <path d="M3 7.5l2.5 2.5L11 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          {chip}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className={index % 2 === 1 ? "lg:order-1" : ""}>
                    <Image src={feature.image} alt={feature.alt} width={420} height={320} className="mx-auto h-auto w-full max-w-md transition duration-500 hover:scale-[1.03]" />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Nearby, no login */}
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

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 py-24">
          <div className="mx-auto max-w-7xl px-5">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-700">How it works</p>
              <h2 id="how-title" className="mt-3 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                From pothole to fixed.
              </h2>
            </div>
            <ol className="relative mt-16 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              <li aria-hidden className="absolute left-[12%] right-[12%] top-10 hidden h-1 rounded-full bg-gradient-to-r from-amber-300 via-sky-300 to-emerald-400 lg:block" />
              {STEPS.map((step, index) => (
                <li key={step.title} className="reveal relative flex flex-col items-center text-center">
                  <span className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-4xl shadow-xl shadow-slate-900/10 ring-1 ring-slate-100">
                    <span aria-hidden>{step.icon}</span>
                    <span className={`absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ring-4 ring-white ${step.color}`}>
                      {index + 1}
                    </span>
                  </span>
                  <h3 className="mt-5 text-xl font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-1 text-slate-500">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="px-3 pb-24 sm:px-5">
          <div className="relative isolate mx-auto grid max-w-7xl items-center gap-8 overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-900 px-6 pt-14 text-white sm:px-12 lg:grid-cols-2 lg:pt-0">
            <div aria-hidden className="dot-grid-light absolute inset-0 -z-10 opacity-40" />
            <div className="text-center lg:py-20 lg:text-left">
              <h2 id="cta-title" className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                Your street.
                <br />
                Your say.
              </h2>
              <p className="mx-auto mt-4 max-w-sm text-lg text-emerald-100/80 lg:mx-0">Join your neighbours in making it better, one fix at a time.</p>
              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
                <Link href="/register" className="rounded-full bg-white px-7 py-3.5 font-semibold text-emerald-900 shadow-xl transition hover:-translate-y-0.5 hover:bg-emerald-50">
                  Create free account
                </Link>
                <Link href="/login" className="rounded-full px-7 py-3.5 font-semibold text-white ring-1 ring-white/40 transition hover:bg-white/10">
                  Log in
                </Link>
              </div>
            </div>
            <Image
              src="/illustrations/neighbours-together.svg"
              alt="Neighbours standing together in front of their city skyline"
              width={480}
              height={300}
              className="mx-auto h-auto w-full max-w-lg self-end"
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-5 py-10 sm:flex-row">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <Logo />
            <p className="text-sm text-slate-500">Neighbourhoods, fixed together.</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-emerald-700">Features</a>
            <a href="#nearby" className="hover:text-emerald-700">Near you</a>
            <Link href="/register" className="hover:text-emerald-700">Sign up</Link>
            <Link href="/login" className="hover:text-emerald-700">Log in</Link>
          </nav>
          <p className="text-sm text-slate-400">© {new Date().getFullYear()} {SITE_NAME}</p>
        </div>
      </footer>
    </div>
  );
}
