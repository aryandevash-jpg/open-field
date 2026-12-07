// Account basics: email verification and change, password change and reset,
// profile, and the session list / sign out everywhere.
//
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { setMailOverride, type Mail } from "../../src/lib/mailer.js";
import { prisma } from "../../src/lib/prisma.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, dataOf, request, startServer } from "../helpers/http.js";

const RUN = `test-account-${Date.now()}`;
const PASSWORD = "first password 1";

let server: Awaited<ReturnType<typeof startServer>>;
const outbox: Mail[] = [];

const api = (method: "GET" | "POST" | "PATCH" | "DELETE", path: string, options: { token?: string; body?: unknown } = {}) =>
  request(server.baseUrl, method, `/api/v1/auth${path}`, options);

// The token in the newest email to `to` whose link contains `path`.
const tokenFrom = (to: string, path: string) => {
  const mail = outbox.filter((m) => m.to === to && m.text.includes(path)).at(-1);
  assert.ok(mail, `no ${path} email to ${to}`);
  return decodeURIComponent(/token=([^\s&]+)/.exec(mail.text)![1]!);
};

const register = async (label: string) => {
  const email = `${RUN}-${label}@openfield.test`;
  dataOf(await api("POST", "/register", { body: { name: `User ${label}`, email, password: PASSWORD } }));
  return email;
};

const login = async (email: string, password = PASSWORD, userAgent = "test-agent") => {
  const response = await fetch(`${server.baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": userAgent },
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json()) as { data?: { token: string } };
  const cookies = response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
  return { status: response.status, token: body.data?.token ?? "", cookies };
};

const withCookies = (method: string, path: string, cookies: string) =>
  fetch(`${server.baseUrl}/api/v1/auth${path}`, { method, headers: { cookie: cookies, "x-openfield-csrf": "1" } });

before(async () => {
  server = await startServer();
  setMailOverride(async (mail) => {
    outbox.push(mail);
  });
});

after(async () => {
  setMailOverride(undefined);
  await server.close();
  await cleanupRun(RUN);
  await prisma.$disconnect();
});

describe("email verification", () => {
  test("registering sends a link that verifies the address once", async () => {
    const email = await register("verify");
    const { token } = await login(email);
    assert.equal(dataOf<{ emailVerifiedAt: string | null }>(await api("GET", "/me", { token })).emailVerifiedAt, null);

    const link = tokenFrom(email, "/verify-email");
    assert.deepEqual(dataOf(await api("POST", "/verify-email", { body: { token: link } })), { email, changed: false });
    assert.ok(dataOf<{ emailVerifiedAt: string | null }>(await api("GET", "/me", { token })).emailVerifiedAt);

    assertError(await api("POST", "/verify-email", { body: { token: link } }), 400, "TOKEN_INVALID");
    assertError(await api("POST", "/me/verification-email", { token }), 409, "EMAIL_ALREADY_VERIFIED");
  });

  test("a resent link replaces the previous one", async () => {
    const email = await register("resend");
    const { token } = await login(email);
    const first = tokenFrom(email, "/verify-email");
    assert.equal((await api("POST", "/me/verification-email", { token })).status, 202);
    const second = tokenFrom(email, "/verify-email");
    assert.notEqual(first, second);
    assertError(await api("POST", "/verify-email", { body: { token: first } }), 400, "TOKEN_INVALID");
    dataOf(await api("POST", "/verify-email", { body: { token: second } }));
  });
});

describe("profile and email change", () => {
  test("users rename themselves", async () => {
    const { token } = await login(await register("rename"));
    assert.equal(dataOf<{ name: string }>(await api("PATCH", "/me", { token, body: { name: "New Name" } })).name, "New Name");
    assertError(await api("PATCH", "/me", { token, body: { name: "x" } }), 422, "VALIDATION_FAILED");
  });

  test("a new email takes effect only after it is confirmed", async () => {
    const email = await register("change");
    const taken = await register("taken");
    const { token } = await login(email);
    const newEmail = `${RUN}-changed@openfield.test`;

    assertError(await api("POST", "/me/email", { token, body: { newEmail, currentPassword: "wrong password" } }), 403, "INVALID_PASSWORD");
    assertError(await api("POST", "/me/email", { token, body: { newEmail: taken, currentPassword: PASSWORD } }), 409, "EMAIL_ALREADY_REGISTERED");
    assertError(await api("POST", "/me/email", { token, body: { newEmail: email, currentPassword: PASSWORD } }), 422, "EMAIL_UNCHANGED");

    assert.equal((await api("POST", "/me/email", { token, body: { newEmail, currentPassword: PASSWORD } })).status, 202);
    assert.equal(dataOf<{ email: string }>(await api("GET", "/me", { token })).email, email);

    const result = dataOf<{ email: string; changed: boolean }>(await api("POST", "/verify-email", { body: { token: tokenFrom(newEmail, "/verify-email") } }));
    assert.deepEqual(result, { email: newEmail, changed: true });
    const me = dataOf<{ email: string; emailVerifiedAt: string | null }>(await api("GET", "/me", { token }));
    assert.equal(me.email, newEmail);
    assert.ok(me.emailVerifiedAt);
    assert.ok(outbox.some((m) => m.to === email && m.subject.includes("email was changed")));
    assert.equal((await login(newEmail)).status, 200);
    assert.equal((await login(email)).status, 401);
  });
});

describe("passwords", () => {
  test("changing the password signs out other devices and old tokens", async () => {
    const email = await register("password");
    const laptop = await login(email, PASSWORD, "laptop");
    const phone = await login(email, PASSWORD, "phone");

    assertError(await api("POST", "/me/password", { token: laptop.token, body: { currentPassword: "nope nope", newPassword: "second password 2" } }), 403, "INVALID_PASSWORD");
    assertError(await api("POST", "/me/password", { token: laptop.token, body: { currentPassword: PASSWORD, newPassword: PASSWORD } }), 422, "VALIDATION_FAILED");

    const changed = dataOf<{ token: string }>(
      await api("POST", "/me/password", { token: laptop.token, body: { currentPassword: PASSWORD, newPassword: "second password 2" } })
    );
    assertError(await api("GET", "/me", { token: laptop.token }), 401, "UNAUTHENTICATED");
    assertError(await api("GET", "/me", { token: phone.token }), 401, "UNAUTHENTICATED");
    dataOf(await api("GET", "/me", { token: changed.token }));
    assert.equal((await withCookies("POST", "/refresh", phone.cookies)).status, 401);

    assert.equal((await login(email)).status, 401);
    assert.equal((await login(email, "second password 2")).status, 200);
    assert.ok(outbox.some((m) => m.to === email && m.subject.includes("password was changed")));
  });

  test("forgotten passwords are reset by a single-use emailed link", async () => {
    const email = await register("reset");
    const before = await login(email);

    const sent = outbox.length;
    assert.equal((await api("POST", "/forgot-password", { body: { email: `${RUN}-nobody@openfield.test` } })).status, 202);
    assert.equal(outbox.length, sent, "no email for unknown addresses");

    assert.equal((await api("POST", "/forgot-password", { body: { email } })).status, 202);
    const link = tokenFrom(email, "/reset-password");
    assert.equal((await api("POST", "/reset-password", { body: { token: link, newPassword: "reset password 3" } })).status, 204);
    assertError(await api("POST", "/reset-password", { body: { token: link, newPassword: "again password 4" } }), 400, "TOKEN_INVALID");

    assertError(await api("GET", "/me", { token: before.token }), 401, "UNAUTHENTICATED");
    const after = await login(email, "reset password 3");
    assert.equal(after.status, 200);
    assert.ok(dataOf<{ emailVerifiedAt: string | null }>(await api("GET", "/me", { token: after.token })).emailVerifiedAt);
  });

  test("expired reset links are refused", async () => {
    const email = await register("expired");
    await api("POST", "/forgot-password", { body: { email } });
    const link = tokenFrom(email, "/reset-password");
    await prisma.accountToken.updateMany({ where: { user: { email } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assertError(await api("POST", "/reset-password", { body: { token: link, newPassword: "late password 5" } }), 400, "TOKEN_INVALID");
  });
});

describe("sessions", () => {
  test("lists devices, signs one out, then everything", async () => {
    const email = await register("sessions");
    const laptop = await login(email, PASSWORD, "Laptop browser");
    const phone = await login(email, PASSWORD, "Phone browser");

    const list = (await (await withCookies("GET", "/sessions", laptop.cookies)).json()) as { data: { id: string; userAgent: string; current: boolean }[] };
    assert.equal(list.data.length, 2);
    const current = list.data.find((s) => s.current);
    assert.equal(current?.userAgent, "Laptop browser");
    const other = list.data.find((s) => !s.current)!;
    assert.equal(other.userAgent, "Phone browser");

    assert.equal((await withCookies("DELETE", `/sessions/${other.id}`, laptop.cookies)).status, 204);
    assert.equal((await withCookies("POST", "/refresh", phone.cookies)).status, 401);
    assert.equal((await withCookies("GET", "/me", laptop.cookies)).status, 200);

    assert.equal((await withCookies("POST", "/sessions/revoke-all", laptop.cookies)).status, 204);
    assert.equal((await withCookies("GET", "/me", laptop.cookies)).status, 401);
    assertError(await api("GET", "/me", { token: laptop.token }), 401, "UNAUTHENTICATED");
  });
});
