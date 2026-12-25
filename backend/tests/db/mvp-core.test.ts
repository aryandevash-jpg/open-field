// MVP core: event meeting points, leaving an event, email invitations to an
// organization, and email copies of report updates.
//
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { setMailOverride, type Mail } from "../../src/lib/mailer.js";
import { prisma } from "../../src/lib/prisma.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, createUser, dataOf, request, startServer, type TestUser } from "../helpers/http.js";

const RUN = `test-mvpcore-${Date.now()}`;
// Far from demo data and other test files.
const HERE = { lat: 26.9124, lng: 75.7873 };
const NEAR = { lat: 26.9144, lng: 75.7873 }; // ~220 m
const FAR = { lat: 27.2124, lng: 75.7873 }; // ~33 km

type Event = { id: string; status: string; location: { lat: number; lng: number } | null; locationName: string | null };
type Participation = { organizationId: string; status: string };

let server: Awaited<ReturnType<typeof startServer>>;
let host: TestUser;
let guest: TestUser;
let outsider: TestUser;
let hostOrg = "";
let guestOrg = "";
const outbox: Mail[] = [];

const api = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, token?: string, body?: unknown) =>
  request(server.baseUrl, method, `/api/v1${path}`, { token, body });
const organization = async (owner: TestUser, label: string) =>
  dataOf<{ id: string }>(await api("POST", "/organizations", owner.token, { name: `${RUN} ${label}` })).id;
const createEvent = async (body: Record<string, unknown>) =>
  api("POST", "/events", host.token, { organizationId: hostOrg, title: "Lake cleanup", startsAt: new Date(Date.now() + 86_400_000).toISOString(), ...body });
// Emails are sent after commit, possibly after the response: wait briefly.
const waitForMail = async (match: (mail: Mail) => boolean, timeoutMs = 3_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const mail = outbox.find(match);
    if (mail) return mail;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return undefined;
};

before(async () => {
  server = await startServer();
  setMailOverride(async (mail) => {
    outbox.push(mail);
  });
  [host, guest, outsider] = await Promise.all([createUser(RUN, "host"), createUser(RUN, "guest"), createUser(RUN, "outsider")]);
  [hostOrg, guestOrg] = await Promise.all([organization(host, "Host"), organization(guest, "Guest")]);
});

after(async () => {
  setMailOverride(undefined);
  await server.close();
  await cleanupRun(RUN);
  await prisma.$disconnect();
});

describe("event meeting points", () => {
  test("an event keeps its point and name, and shows up in the feed nearby", async () => {
    const event = dataOf<Event>(await createEvent({ location: NEAR, locationName: "Gate 2" }));
    assert.deepEqual(event.location, NEAR);
    assert.equal(event.locationName, "Gate 2");
    const elsewhere = dataOf<Event>(await createEvent({ title: "Far away drive", location: FAR }));
    const nowhere = dataOf<Event>(await createEvent({ title: "No place yet" }));
    assert.equal(nowhere.location, null);

    const feed = dataOf<{ events: { id: string; distanceMeters: number; locationName: string | null }[] }>(
      await api("GET", `/feed?lat=${HERE.lat}&lng=${HERE.lng}&radiusMeters=5000`, outsider.token)
    );
    const ids = feed.events.map((e) => e.id);
    assert.ok(ids.includes(event.id));
    assert.ok(!ids.includes(elsewhere.id) && !ids.includes(nowhere.id));
    const nearby = feed.events.find((e) => e.id === event.id)!;
    assert.ok(nearby.distanceMeters > 200 && nearby.distanceMeters < 240);
    assert.equal(nearby.locationName, "Gate 2");
    // Visitors without a login see it too.
    const publicFeed = dataOf<{ events: { id: string }[] }>(await api("GET", `/feed/public?lat=${HERE.lat}&lng=${HERE.lng}&radiusMeters=5000`));
    assert.ok(publicFeed.events.some((e) => e.id === event.id));
  });

  test("hosts move or clear the point; a name needs a point", async () => {
    assertError(await createEvent({ locationName: "Somewhere" }), 422, "VALIDATION_FAILED");
    const event = dataOf<Event>(await createEvent({}));
    assertError(await api("PATCH", `/events/${event.id}`, host.token, { locationName: "Gate 3" }), 422, "EVENT_LOCATION_NAME_WITHOUT_LOCATION");

    const moved = dataOf<Event>(await api("PATCH", `/events/${event.id}`, host.token, { location: HERE, locationName: "Main gate" }));
    assert.deepEqual(moved.location, HERE);
    assert.equal(moved.locationName, "Main gate");
    const cleared = dataOf<Event>(await api("PATCH", `/events/${event.id}`, host.token, { location: null }));
    assert.equal(cleared.location, null);
    assert.equal(cleared.locationName, null);

    assertError(await api("PATCH", `/events/${event.id}`, outsider.token, { location: HERE }), 403, "FORBIDDEN");
    dataOf(await api("POST", `/events/${event.id}/cancel`, host.token));
    assertError(await api("PATCH", `/events/${event.id}`, host.token, { location: HERE }), 409, "EVENT_NOT_EDITABLE");
  });
});

describe("leaving an event", () => {
  test("a participant withdraws, loses access, and can ask again", async () => {
    const event = dataOf<Event>(await createEvent({ title: "Tree planting" }));
    dataOf(await api("POST", `/events/${event.id}/participation-requests`, guest.token, { organizationId: guestOrg }));
    dataOf(await api("POST", `/events/${event.id}/participations/${guestOrg}/approve`, host.token));

    const mine = dataOf<Participation[]>(await api("GET", `/events/${event.id}/my-participations`, guest.token));
    assert.deepEqual(mine.map((p) => p.status), ["APPROVED"]);
    assert.deepEqual(dataOf<Participation[]>(await api("GET", `/events/${event.id}/my-participations`, outsider.token)), []);
    dataOf(await api("GET", `/events/${event.id}/reports`, guest.token));

    // Only the participating organization's managers can withdraw it.
    assertError(await api("POST", `/events/${event.id}/participations/${guestOrg}/withdraw`, host.token), 403, "FORBIDDEN");
    const left = dataOf<Participation>(await api("POST", `/events/${event.id}/participations/${guestOrg}/withdraw`, guest.token));
    assert.equal(left.status, "WITHDRAWN");
    assertError(await api("POST", `/events/${event.id}/participations/${guestOrg}/withdraw`, guest.token), 409, "PARTICIPATION_NOT_ACTIVE");
    assertError(await api("GET", `/events/${event.id}/reports`, guest.token), 403, "FORBIDDEN");

    const told = await prisma.notification.findFirst({ where: { userId: host.id, eventId: event.id, type: "EVENT_PARTICIPATION_WITHDRAWN" } });
    assert.ok(told);

    const again = dataOf<Participation>(await api("POST", `/events/${event.id}/participation-requests`, guest.token, { organizationId: guestOrg }));
    assert.equal(again.status, "PENDING");
  });
});

describe("email invitations", () => {
  const tokenFor = (email: string) => {
    const mail = outbox.filter((m) => m.to === email && m.text.includes("/invitations/accept")).at(-1);
    assert.ok(mail, `no invitation email to ${email}`);
    return decodeURIComponent(/token=([^\s&]+)/.exec(mail.text)![1]!);
  };

  test("someone without an account is invited, signs up and joins", async () => {
    const email = `${RUN}-newbie@openfield.test`;
    const invitation = dataOf<{ id: string; email: string; role: string }>(
      await api("POST", `/organizations/${hostOrg}/invitations`, host.token, { email: email.toUpperCase(), role: "COORDINATOR" })
    );
    assert.equal(invitation.email, email);
    assert.equal((invitation as Record<string, unknown>).tokenHash, undefined);
    const token = tokenFor(email);

    const preview = dataOf<{ organization: { id: string }; role: string; email: string; accountExists: boolean }>(
      await api("POST", "/invitations/preview", undefined, { token })
    );
    assert.equal(preview.organization.id, hostOrg);
    assert.equal(preview.role, "COORDINATOR");
    assert.equal(preview.accountExists, false);

    // A different signed-in user cannot use the link.
    assertError(await api("POST", "/invitations/accept", outsider.token, { token }), 403, "INVITATION_EMAIL_MISMATCH");

    dataOf(await api("POST", "/auth/register", undefined, { name: "New Volunteer", email, password: "a good password 1" }));
    const login = dataOf<{ token: string }>(await api("POST", "/auth/login", undefined, { email, password: "a good password 1" }));
    const membership = dataOf<{ role: string; status: string; organization: { id: string } }>(
      await api("POST", "/invitations/accept", login.token, { token })
    );
    assert.equal(membership.role, "COORDINATOR");
    assert.equal(membership.organization.id, hostOrg);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    assert.ok(user.emailVerifiedAt, "following the link verifies the address");
    assert.ok(await prisma.notification.findFirst({ where: { userId: host.id, type: "ORGANIZATION_MEMBER_JOINED" } }));

    assertError(await api("POST", "/invitations/accept", login.token, { token }), 400, "TOKEN_INVALID");
    assertError(await api("POST", `/organizations/${hostOrg}/invitations`, host.token, { email }), 409, "MEMBER_ALREADY_EXISTS");
  });

  test("inviting again replaces the link; revoked links stop working; only managers invite", async () => {
    const email = `${RUN}-later@openfield.test`;
    dataOf(await api("POST", `/organizations/${hostOrg}/invitations`, host.token, { email }));
    const first = tokenFor(email);
    const second = dataOf<{ id: string }>(await api("POST", `/organizations/${hostOrg}/invitations`, host.token, { email }));
    const latest = tokenFor(email);
    assert.notEqual(first, latest);
    assertError(await api("POST", "/invitations/preview", undefined, { token: first }), 400, "TOKEN_INVALID");

    const open = dataOf<{ id: string }[]>(await api("GET", `/organizations/${hostOrg}/invitations`, host.token));
    assert.deepEqual(open.filter((i) => i.id === second.id).length, 1);

    assert.equal((await api("DELETE", `/organizations/${hostOrg}/invitations/${second.id}`, host.token)).status, 204);
    assert.equal((await api("DELETE", `/organizations/${hostOrg}/invitations/${second.id}`, host.token)).status, 204);
    assertError(await api("POST", "/invitations/preview", undefined, { token: latest }), 400, "TOKEN_INVALID");

    assertError(await api("POST", `/organizations/${hostOrg}/invitations`, outsider.token, { email }), 403, "FORBIDDEN");
    assertError(await api("POST", `/organizations/${hostOrg}/invitations`, host.token, { email, role: "OWNER" }), 422, "VALIDATION_FAILED");
  });
});

describe("report update emails", () => {
  test("the reporter and followers are emailed important updates, unless they opted out", async () => {
    const [reporter, follower, quiet, unverified, verifier] = await Promise.all([
      createUser(RUN, "reporter"),
      // Following needs view access; platform admins can see every report.
      createUser(RUN, "follower", { isPlatformAdmin: true }),
      createUser(RUN, "quiet", { isPlatformAdmin: true }),
      createUser(RUN, "unverified", { isPlatformAdmin: true }),
      createUser(RUN, "verifier", { isPlatformAdmin: true }),
    ]);
    await prisma.user.updateMany({ where: { id: { in: [reporter.id, follower.id, quiet.id] } }, data: { emailVerifiedAt: new Date() } });
    dataOf(await api("PATCH", "/auth/me", quiet.token, { emailNotifications: false }));
    const me = dataOf<{ emailNotifications: boolean }>(await api("GET", "/auth/me", quiet.token));
    assert.equal(me.emailNotifications, false);

    const categoryId = (await prisma.category.create({ data: { name: "Potholes", slug: `${RUN}-potholes` } })).id;
    const report = dataOf<{ id: string }>(
      await api("POST", "/reports", reporter.token, { title: "Deep pothole", description: "Near the school", categoryId, location: HERE })
    );
    for (const user of [follower, quiet, unverified]) dataOf(await api("PUT", `/reports/${report.id}/subscription`, user.token));

    dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));
    dataOf(await api("POST", `/reports/${report.id}/verify`, verifier.token));

    const toReporter = await waitForMail((m) => m.to === reporter.email && m.subject.includes("was verified"));
    assert.ok(toReporter, "reporter emailed");
    assert.ok(toReporter.text.includes(`/reports/${report.id}`));
    assert.ok(await waitForMail((m) => m.to === follower.email && m.subject.includes("was verified")), "follower emailed");
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.ok(!outbox.some((m) => m.to === quiet.email), "opted-out follower not emailed");
    assert.ok(!outbox.some((m) => m.to === unverified.email), "unverified follower not emailed");
    // "Under review" stays in-app only.
    assert.ok(!outbox.some((m) => m.to === reporter.email && m.subject.includes("being reviewed")));
    // ...but the in-app notifications are still there for everyone.
    assert.equal(await prisma.notification.count({ where: { reportId: report.id, type: "REPORT_VERIFIED" } }), 4);
  });
});
