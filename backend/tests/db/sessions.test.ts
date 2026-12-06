// Cookie sessions: login cookies, CSRF header on cookie writes, refresh
// rotation with reuse detection, logout, and sockets authenticated by cookie.
//
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";
import { io as connect } from "socket.io-client";
import app from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { prisma } from "../../src/lib/prisma.js";
import { startRealtime, stopRealtime } from "../../src/lib/realtime.js";
import { cleanupRun } from "../helpers/cleanup.js";

const RUN = `test-sessions-${Date.now()}`;
const EMAIL = `${RUN}-user@openfield.test`;
const PASSWORD = "correct horse battery";

let baseUrl = "";

// Collects Set-Cookie values into a "name=value" jar, like a browser would.
const jarFrom = (response: Response, jar: Record<string, string> = {}) => {
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const [name, ...value] = pair!.split("=");
    if (line.includes("Expires=Thu, 01 Jan 1970")) delete jar[name!];
    else jar[name!] = value.join("=");
  }
  return jar;
};
const cookieHeader = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");

const call = (method: string, path: string, jar: Record<string, string>, options: { csrf?: boolean; body?: unknown } = {}) =>
  fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      cookie: cookieHeader(jar),
      ...(options.csrf ? { "x-openfield-csrf": "1" } : {}),
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

const login = async () => {
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  assert.equal(response.status, 200);
  return { response, jar: jarFrom(response) };
};

before(async () => {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await startRealtime(server, async () => true);
  await prisma.user.create({ data: { name: "Session user", email: EMAIL, passwordHash: await bcrypt.hash(PASSWORD, 4) } });
});

after(async () => {
  await stopRealtime();
  await cleanupRun(RUN);
  await prisma.$disconnect();
});

test("login sets httpOnly cookies that authenticate requests", async () => {
  const { response, jar } = await login();
  const lines = response.headers.getSetCookie();
  assert.ok(lines.some((line) => line.startsWith("of_at=") && /HttpOnly/i.test(line) && /SameSite=Lax/i.test(line)));
  assert.ok(lines.some((line) => line.startsWith("of_rt=") && /Path=\/api\/v1\/auth/.test(line)));
  const me = await call("GET", "/auth/me", jar);
  assert.equal(me.status, 200);
  assert.equal(((await me.json()) as { data: { email: string } }).data.email, EMAIL);
});

test("cookie-authenticated writes need the CSRF header", async () => {
  const { jar } = await login();
  const blocked = await call("POST", "/notifications/read-all", jar);
  assert.equal(blocked.status, 403);
  assert.equal(((await blocked.json()) as { code: string }).code, "CSRF_HEADER_MISSING");
  assert.equal((await call("POST", "/notifications/read-all", jar, { csrf: true })).status, 204);
});

test("refresh rotates the token; reusing an old one revokes the session", async () => {
  const { jar } = await login();
  const original = jar.of_rt!;

  const refreshed = await call("POST", "/auth/refresh", jar);
  assert.equal(refreshed.status, 204);
  jarFrom(refreshed, jar);
  assert.notEqual(jar.of_rt, original);
  assert.equal((await call("GET", "/auth/me", jar)).status, 200);

  // A stolen copy of the old token is used: the whole family is revoked.
  const replay = await call("POST", "/auth/refresh", { of_rt: original });
  assert.equal(replay.status, 401);
  assert.equal(((await replay.json()) as { code: string }).code, "SESSION_REVOKED");
  assert.equal((await call("POST", "/auth/refresh", jar)).status, 401);
});

test("logout revokes the refresh token and clears cookies", async () => {
  const { jar } = await login();
  const loggedOut = await call("POST", "/auth/logout", jar);
  assert.equal(loggedOut.status, 204);
  assert.ok(loggedOut.headers.getSetCookie().some((line) => line.startsWith("of_at=;")));
  assert.equal((await call("POST", "/auth/refresh", jar)).status, 401);
});

test("sockets accept the session cookie only from an allowed origin", async () => {
  const { jar } = await login();
  const open = (origin: string) =>
    new Promise<string>((resolve) => {
      const socket = connect(baseUrl, { transports: ["websocket"], reconnection: false, extraHeaders: { cookie: cookieHeader(jar), origin } });
      socket.once("connect", () => { socket.disconnect(); resolve("connected"); });
      socket.once("connect_error", (error) => { socket.disconnect(); resolve(error.message); });
    });
  assert.equal(await open(env.CORS_ORIGINS[0]!), "connected");
  assert.equal(await open("https://evil.example"), "UNAUTHORIZED");
});
