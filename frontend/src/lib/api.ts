// Small fetch wrapper for the OpenField API. Every error from the backend has
// the shape { success: false, code, message }; it is thrown as ApiError so
// pages can show the message or branch on the code.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path?: (string | number)[]; message: string }[]
  ) {
    super(message);
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

// The session lives in httpOnly cookies set by the backend (via the Next.js
// /api proxy); page scripts never see a token. Every request sends the CSRF
// header the backend requires on cookie-authenticated writes.
const send = (method: Method, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, {
    method,
    credentials: "same-origin",
    headers: { "x-openfield-csrf": "1", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

// One refresh at a time, shared by every request that hit an expired cookie.
let refreshing: Promise<boolean> | null = null;
export const refreshSession = () => {
  refreshing ??= send("POST", "/auth/refresh")
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
};

// Auth endpoints that answer 401 for a reason a refresh cannot fix.
const NO_RETRY = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout", "/auth/verify-email", "/auth/forgot-password", "/auth/reset-password"];

export async function api<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
  let response = await send(method, path, body);
  // The access cookie lasts 15 minutes: refresh once and retry.
  if (response.status === 401 && !NO_RETRY.some((p) => path.startsWith(p)) && (await refreshSession())) {
    response = await send(method, path, body);
  }
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const json = text ? (JSON.parse(text) as { data?: T; code?: string; message?: string; errors?: ApiError["details"] }) : {};
  if (!response.ok) {
    throw new ApiError(response.status, json.code ?? "ERROR", json.message ?? response.statusText, json.errors);
  }
  return json.data as T;
}

// A readable one-line message, including the first validation issue.
export const errorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    const first = error.details?.[0];
    return first ? `${error.message}: ${first.path?.join(".") || "input"} — ${first.message}` : error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong";
};
