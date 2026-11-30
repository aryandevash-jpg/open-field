// Photo uploads against a real S3-compatible bucket (local MinIO in dev).
// Skipped when S3_BUCKET is not set.
//
//   npm run minio      (in another terminal)
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { env } from "../../src/config/env.js";
import { prisma } from "../../src/lib/prisma.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, createUser, dataOf, request, startServer, type TestUser } from "../helpers/http.js";

const RUN = `test-uploads-${Date.now()}`;
const SPOT = { lat: 18.5204, lng: 73.8567 };
// Smallest valid PNG (1x1 transparent pixel).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

type Target = { key: string; uploadUrl: string };
type Media = { url: string; uploaded: boolean; contentType: string | null };

let server: Awaited<ReturnType<typeof startServer>>;
let reporter: TestUser;
let other: TestUser;
let categoryId = "";

const api = (method: "GET" | "POST", path: string, token: string, body?: unknown) =>
  request(server.baseUrl, method, `/api/v1${path}`, { token, body });

const uploadTarget = async (user: TestUser, contentType = "image/png") =>
  dataOf<Target>(await api("POST", "/uploads", user.token, { contentType }));

const put = (target: Target, body: Buffer, contentType = "image/png") =>
  fetch(target.uploadUrl, { method: "PUT", headers: { "content-type": contentType }, body: new Uint8Array(body) });

const reportWith = (user: TestUser, media: unknown[]) =>
  api("POST", "/reports", user.token, { title: "Broken bench", description: "Snapped in half", categoryId, location: SPOT, media });

describe("photo uploads", { skip: env.S3.bucket ? false : "S3_BUCKET not set" }, () => {
  before(async () => {
    server = await startServer();
    [reporter, other] = await Promise.all([createUser(RUN, "reporter"), createUser(RUN, "other")]);
    categoryId = (await prisma.category.create({ data: { name: "Benches", slug: `${RUN}-benches` } })).id;
  });

  after(async () => {
    await cleanupRun(RUN);
    await server.close();
    await prisma.$disconnect();
  });

  test("upload, attach to a report, and read back through a signed URL", async () => {
    const target = await uploadTarget(reporter);
    assert.match(target.key, new RegExp(`^uploads/${reporter.id}/[0-9a-f-]{36}\\.png$`));
    assert.equal((await put(target, PNG)).status, 200);

    const report = dataOf<{ id: string; media: Media[] }>(await reportWith(reporter, [{ key: target.key }]));
    assert.equal(report.media.length, 1);
    const [photo] = report.media;
    assert.equal(photo?.uploaded, true);
    assert.equal(photo?.contentType, "image/png");
    assert.match(photo!.url, /X-Amz-Signature=/);
    assert.ok(!JSON.stringify(report).includes("storageKey"));

    const download = await fetch(photo!.url);
    assert.equal(download.status, 200);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), PNG);

    // Without the signature the object is not readable: the bucket is private.
    assert.equal((await fetch(photo!.url.split("?")[0]!)).status, 403);
  });

  test("an attached file cannot be attached again", async () => {
    const target = await uploadTarget(reporter);
    await put(target, PNG);
    dataOf(await reportWith(reporter, [{ key: target.key }]));
    assertError(await reportWith(reporter, [{ key: target.key }]), 409, "UPLOAD_ALREADY_USED");
  });

  test("another user's upload cannot be attached", async () => {
    const target = await uploadTarget(other);
    await put(target, PNG);
    assertError(await reportWith(reporter, [{ key: target.key }]), 422, "UPLOAD_INVALID");
  });

  test("a key that was never uploaded is rejected", async () => {
    const target = await uploadTarget(reporter);
    assertError(await reportWith(reporter, [{ key: target.key }]), 422, "UPLOAD_INVALID");
  });

  test("files over 10 MB are rejected when attached", async () => {
    const target = await uploadTarget(reporter);
    assert.equal((await put(target, Buffer.alloc(10 * 1024 * 1024 + 1))).status, 200);
    assertError(await reportWith(reporter, [{ key: target.key }]), 422, "UPLOAD_TOO_LARGE");
  });

  test("the signed URL only accepts the declared content type", async () => {
    const target = await uploadTarget(reporter);
    assert.equal((await put(target, Buffer.from("not an image"), "text/plain")).status, 403);
  });

  test("unsupported types cannot get an upload URL", async () => {
    assertError(await api("POST", "/uploads", reporter.token, { contentType: "image/gif" }), 422, "VALIDATION_FAILED");
  });
});
