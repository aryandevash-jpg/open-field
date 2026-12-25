// Where to go after logging in or signing up: `?next=/some/path` when it is a
// path on this site (never another origin), otherwise the feed.
export const nextPath = () => {
  if (typeof window === "undefined") return "/feed";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/feed";
};

export const queryParam = (name: string) =>
  typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name);
