// Home feed: nearby activity around a point.
//
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../../src/lib/prisma.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, createUser, dataOf, request, startServer, type TestUser } from "../helpers/http.js";

const RUN = `test-feed-${Date.now()}`;
// A spot far from the demo data so other rows don't interfere.
const HOME = { lat: 12.9716, lng: 77.5946 };
const NEAR = { lat: 12.9736, lng: 77.5946 }; // ~220 m
const FAR = { lat: 13.0716, lng: 77.5946 }; // ~11 km

type Feed = {
  stats: { reported: number; inProgress: number; resolved: number };
  items: { id: string; title: string; categoryName: string; distanceMeters: number; lastAction: string | null; isMine: boolean; canView: boolean; description?: string }[];
  organizations: { id: string; name: string }[];
};

let server: Awaited<ReturnType<typeof startServer>>;
let reporter: TestUser;
let neighbour: TestUser;
let verifier: TestUser;
let categoryId = "";

const api = (method: "GET" | "POST", path: string, token: string, body?: unknown) =>
  request(server.baseUrl, method, `/api/v1${path}`, { token, body });
const report = async (title: string, location: { lat: number; lng: number }) =>
  dataOf<{ id: string }>(await api("POST", "/reports", reporter.token, { title, description: "Private details", categoryId, location }));
const feed = async (user: TestUser, radius = 5_000) =>
  dataOf<Feed>(await api("GET", `/feed?lat=${HOME.lat}&lng=${HOME.lng}&radiusMeters=${radius}`, user.token));

before(async () => {
  server = await startServer();
  [reporter, neighbour] = await Promise.all([createUser(RUN, "reporter"), createUser(RUN, "neighbour")]);
  verifier = await createUser(RUN, "verifier", { isPlatformAdmin: true });
  categoryId = (await prisma.category.create({ data: { name: "Streetlights", slug: `${RUN}-lights` } })).id;
});

after(async () => {
  await cleanupRun(RUN);
  await server.close();
  await prisma.$disconnect();
});

test("lists nearby reports with stats, newest activity first, as summaries", async () => {
  const open = await report("Light out on 5th street", NEAR);
  const verified = await report("Flickering light", HOME);
  await report("Far away light", FAR);
  const rejected = await report("Not a problem", HOME);
  for (const id of [verified.id, rejected.id]) dataOf(await api("POST", `/reports/${id}/start-review`, verifier.token));
  dataOf(await api("POST", `/reports/${verified.id}/verify`, verifier.token));
  dataOf(await api("POST", `/reports/${rejected.id}/reject`, verifier.token, { reason: "Not an issue" }));

  const result = await feed(neighbour);
  const titles = result.items.map((item) => item.title);
  assert.deepEqual(titles, ["Flickering light", "Light out on 5th street"]);
  assert.deepEqual(result.stats, { reported: 1, inProgress: 1, resolved: 0 });

  const [first, second] = result.items;
  assert.equal(first?.lastAction, "VERIFY");
  assert.equal(first?.categoryName, "Streetlights");
  assert.equal(first?.distanceMeters, 0);
  assert.ok(second!.distanceMeters > 200 && second!.distanceMeters < 240);
  assert.equal(first?.description, undefined);

  // The neighbour sees summaries but cannot open them; the reporter and admins can.
  assert.ok(result.items.every((item) => !item.isMine && !item.canView));
  const mine = await feed(reporter);
  assert.ok(mine.items.every((item) => item.isMine && item.canView));
  assert.ok((await feed(verifier)).items.every((item) => item.canView));
  assert.ok(mine.items.some((item) => item.id === open.id));
});

test("a larger radius includes farther reports", async () => {
  const titles = (await feed(neighbour, 25_000)).items.map((item) => item.title);
  assert.ok(titles.includes("Far away light"));
});

test("validates the query", async () => {
  assertError(await api("GET", `/feed?lat=${HOME.lat}&lng=${HOME.lng}&radiusMeters=100`, neighbour.token), 422, "VALIDATION_FAILED");
});

test("visitors without a login get the same items, anonymised and not openable", async () => {
  const response = await request(server.baseUrl, "GET", `/api/v1/feed/public?lat=${HOME.lat}&lng=${HOME.lng}&radiusMeters=5000`);
  const result = dataOf<Feed & { items: { location: { lat: number; lng: number } }[] }>(response);
  assert.deepEqual(
    result.items.map((item) => item.title),
    (await feed(neighbour)).items.map((item) => item.title)
  );
  for (const item of result.items) {
    assert.equal(item.isMine, false);
    assert.equal(item.canView, false);
    assert.equal(item.distanceMeters % 50, 0);
    assert.ok(Math.abs(item.location.lat * 1000 - Math.round(item.location.lat * 1000)) < 1e-6);
  }
  // NEAR is ~222 m away, rounded to 200.
  assert.ok(result.items.some((item) => item.distanceMeters === 200));
});
