"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "./api";

// Loads `path` (skipped while null) and exposes reload() for after mutations.
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);

  const reload = useCallback(async () => {
    if (path === null) return;
    setLoading(true);
    try {
      setData(await api<T>("GET", path));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

// A cursor-paginated list ({ items, nextCursor }). `reload` starts over;
// `loadMore` appends the next page. Extra response fields (e.g. `unread`)
// come from the latest page.
export function usePaged<T, X extends object = object>(path: string | null) {
  type Page = { items: T[]; nextCursor: string | null } & X;
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);

  const fetchPage = useCallback(
    (cursor?: string) => api<Page>("GET", `${path}${path!.includes("?") ? "&" : "?"}${cursor ? `cursor=${encodeURIComponent(cursor)}` : ""}`),
    [path]
  );

  const reload = useCallback(async () => {
    if (path === null) return;
    setLoading(true);
    try {
      setData(await fetchPage());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [path, fetchPage]);

  const loadMore = useCallback(async () => {
    if (!data?.nextCursor) return;
    setLoading(true);
    try {
      const next = await fetchPage(data.nextCursor);
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [data, fetchPage]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload, loadMore, hasMore: Boolean(data?.nextCursor) };
}

// Wraps a mutation: tracks busy state and the last error message.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, run, setError };
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

// "just now", "5 min ago", "3 h ago", "2 days ago", then a date.
export const timeAgo = (iso: string) => {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} day${seconds < 2 * 86_400 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

export const formatDistance = (meters: number) => (meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`);
