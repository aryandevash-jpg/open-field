// Live updates (Socket.IO + Redis), media input validation and duplicate
// suggestions (nearby reports).
//
//   npm run test:db   (Redis must be running when REDIS_URL is set)

import "dotenv/config";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { io as connect, type Socket } from "socket.io-client";
import app from "../../src/app.js";
import { prisma } from "../../src/lib/prisma.js";
import { startRealtime, stopRealtime, transaction } from "../../src/lib/realtime.js";
import { notify } from "../../src/modules/notifications/notification.service.js";
import { assertCanViewReport } from "../../src/modules/reports/report.service.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, createUser, dataOf, request, type TestUser } from "../helpers/http.js";

const RUN = `test-live-${Date.now()}`;
const SPOT = { lat: 18.5204, lng: 73.8567 };
// ~80 m north and ~1.1 km north of SPOT.
const NEAR = { lat: 18.5211, lng: 73.8567 };
const FAR = { lat: 18.5304, lng: 73.8567 };

let baseUrl = "";
let reporter: TestUser;
let other: TestUser;
let verifier: TestUser;
let categoryId = "";
let otherCategoryId = "";
const sockets: Socket[] = [];

const api = (method: "GET" | "POST", path: string, token: string, body?: unknown) =>
  request(baseUrl, method, `/api/v1${path}`, { token, body });

const createReport = async (user: TestUser, location: { lat: number; lng: number }, category = categoryId, title = "Overflowing bin") =>
  dataOf<{ id: string }>(await api("POST", "/reports", user.token, { title, description: "Needs pickup", categoryId: category, location }));

const socketFor = async (user: TestUser) => {
  const socket = connect(baseUrl, { auth: { token: user.token }, transports: ["websocket"], reconnection: false });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return socket;
};

// Resolves with the next `event` on `socket`, or undefined after `ms`.
const next = <T>(socket: Socket, event: string, ms = 1_500) =>
  new Promise<T | undefined>((resolve) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve(undefined);
    }, ms);
    const handler = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });

before(async () => {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await startRealtime(server, async (userId, reportId) => {
    await assertCanViewReport(userId, reportId);
    return true;
  });

  [reporter, other] = await Promise.all([createUser(RUN, "reporter"), createUser(RUN, "other")]);
  verifier = await createUser(RUN, "verifier", { isPlatformAdmin: true });
  categoryId = (await prisma.category.create({ data: { name: "Bins", slug: `${RUN}-bins` } })).id;
  otherCategoryId = (await prisma.category.create({ data: { name: "Lights", slug: `${RUN}-lights` } })).id;
});

after(async () => {
  sockets.forEach((socket) => socket.disconnect());
  await stopRealtime();
  await cleanupRun(RUN);
  await prisma.$disconnect();
});

describe("realtime", () => {
  test("a socket without a valid token is refused", async () => {
    const socket = connect(baseUrl, { auth: { token: "nope" }, transports: ["websocket"], reconnection: false });
    sockets.push(socket);
    const error = await new Promise<Error>((resolve) => socket.once("connect_error", resolve));
    assert.equal(error.message, "UNAUTHORIZED");
  });

  test("notifications are pushed after commit and dropped on rollback", async () => {
    const socket = await socketFor(other);

    const rolledBack = next(socket, "notification", 800);
    await assert.rejects(
      transaction(async (tx) => {
        await notify(tx, [other.id], { type: "TEST", title: "never" });
        throw new Error("ROLLBACK");
      }),
      /ROLLBACK/
    );
    assert.equal(await rolledBack, undefined);

    const delivered = next<{ type: string; title: string }>(socket, "notification");
    await transaction((tx) => notify(tx, [other.id], { type: "TEST", title: "hello" }));
    assert.deepEqual(await delivered, { type: "TEST", title: "hello" });
  });

  test("report watchers get report:changed; others cannot watch", async () => {
    const report = await createReport(reporter, SPOT);
    const reporterSocket = await socketFor(reporter);
    const otherSocket = await socketFor(other);

    assert.equal(await reporterSocket.emitWithAck("report:watch", report.id), true);
    assert.equal(await otherSocket.emitWithAck("report:watch", report.id), false);

    const changed = next<{ reportId: string }>(reporterSocket, "report:changed");
    const notified = next<{ type: string; reportId: string }>(reporterSocket, "notification");
    const leaked = next(otherSocket, "report:changed", 800);
    dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));

    assert.deepEqual(await changed, { reportId: report.id });
    assert.equal((await notified)?.type, "REPORT_UNDER_REVIEW");
    assert.equal(await leaked, undefined);
  });
});

describe("media input", () => {
  test("external URLs still work; keys must be the caller's own uploads", async () => {
    const withUrl = await api("POST", "/reports", reporter.token, {
      title: "Pothole",
      description: "Deep",
      categoryId,
      location: SPOT,
      media: [{ url: "https://example.com/photo.jpg", contentType: "image/jpeg" }],
    });
    const report = dataOf<{ media: { url: string; uploaded: boolean }[] }>(withUrl);
    assert.deepEqual(
      report.media.map(({ url, uploaded }) => ({ url, uploaded })),
      [{ url: "https://example.com/photo.jpg", uploaded: false }]
    );

    // Another user's key is rejected before any storage call (or the server
    // has no bucket configured, which is also a refusal).
    const foreignKey = `uploads/${other.id}/00000000-0000-4000-8000-000000000000.jpg`;
    const response = await api("POST", "/reports", reporter.token, {
      title: "Pothole",
      description: "Deep",
      categoryId,
      location: SPOT,
      media: [{ key: foreignKey }],
    });
    assert.ok([422, 503].includes(response.status), `unexpected status ${response.status}`);
  });
});

describe("nearby reports (duplicate suggestions)", () => {
  test("returns open, same-category reports within the radius, closest first", async () => {
    const near = await createReport(other, NEAR, categoryId, "Bin near");
    await createReport(other, FAR, categoryId, "Bin far");
    await createReport(other, NEAR, otherCategoryId, "Light near");
    const rejected = await createReport(other, NEAR, categoryId, "Rejected bin");
    dataOf(await api("POST", `/reports/${rejected.id}/start-review`, verifier.token));
    dataOf(await api("POST", `/reports/${rejected.id}/reject`, verifier.token, { reason: "Not an issue" }));

    const results = dataOf<{ id: string; title: string; distanceMeters: number; description?: string }[]>(
      await api("GET", `/reports/nearby?lat=${SPOT.lat}&lng=${SPOT.lng}&categoryId=${categoryId}`, reporter.token)
    );
    const titles = results.map((report) => report.title);
    assert.ok(titles.includes("Bin near"));
    assert.ok(!titles.includes("Bin far"));
    assert.ok(!titles.includes("Light near"));
    assert.ok(!titles.includes("Rejected bin"));
    assert.equal(results[0]?.distanceMeters, 0); // the reports created at SPOT above
    const nearDistance = results.find((report) => report.id === near.id)?.distanceMeters ?? -1;
    assert.ok(nearDistance > 70 && nearDistance < 85, `distance ${nearDistance}`);
    assert.equal(results[0]?.description, undefined);

    const excluding = dataOf<{ id: string }[]>(
      await api("GET", `/reports/nearby?lat=${NEAR.lat}&lng=${NEAR.lng}&categoryId=${categoryId}&excludeReportId=${near.id}`, verifier.token)
    );
    assert.ok(!excluding.some((report) => report.id === near.id));
  });

  test("validates the query", async () => {
    assertError(await api("GET", `/reports/nearby?lat=100&lng=0&categoryId=${categoryId}`, reporter.token), 422, "VALIDATION_FAILED");
  });
});
