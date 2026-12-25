// Everyday features: organization management, event drafts / cancel /
// participant removal, report editing / corrections / following, the claim
// maintenance job, and cursor pagination.
//
//   npm run test:db

import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { OrganizationRole } from "../../src/generated/prisma/client.js";
import { prisma } from "../../src/lib/prisma.js";
import { runClaimMaintenance } from "../../src/modules/assignments/assignment.service.js";
import { createOrganization } from "../../src/modules/organizations/organization.service.js";
import { cleanupRun } from "../helpers/cleanup.js";
import { assertError, createUser, dataOf, request, startServer, type TestUser } from "../helpers/http.js";

const RUN = `test-everyday-${Date.now()}`;
const PUNE_SQUARE = [[73.8, 18.48], [73.92, 18.48], [73.92, 18.58], [73.8, 18.58], [73.8, 18.48]];
const SPOT = { lat: 18.5204, lng: 73.8567 };

type Membership = { id: string; role: string; user: { id: string } };
type Report = { id: string; title: string; status: string; version: number; categoryId: string; location: { lat: number; lng: number }; isSubscribed?: boolean };
type Notification = { type: string; title: string; reportId: string | null };

let server: Awaited<ReturnType<typeof startServer>>;
let owner: TestUser;
let admin: TestUser;
let member: TestUser;
let outsider: TestUser;
let reporter: TestUser;
let verifier: TestUser;
let partnerOwner: TestUser;
let organizationId = "";
let partnerId = "";
let categoryId = "";
let otherCategoryId = "";

const api = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, token: string, body?: unknown) =>
  request(server.baseUrl, method, `/api/v1${path}`, { token, body });
const notificationsOf = async (user: TestUser) =>
  dataOf<{ items: Notification[] }>(await api("GET", "/notifications?limit=100", user.token)).items;
const newReport = async (title = "Overflowing bin") =>
  dataOf<Report>(await api("POST", "/reports", reporter.token, { title, description: "Needs pickup", categoryId, location: SPOT }));

before(async () => {
  server = await startServer();
  [owner, admin, member, outsider, reporter, partnerOwner] = await Promise.all(
    ["owner", "admin", "member", "outsider", "reporter", "partner"].map((label) => createUser(RUN, label))
  );
  verifier = await createUser(RUN, "verifier", { isPlatformAdmin: true });
  categoryId = (await prisma.category.create({ data: { name: "Bins", slug: `${RUN}-bins` } })).id;
  otherCategoryId = (await prisma.category.create({ data: { name: "Lights", slug: `${RUN}-lights` } })).id;

  organizationId = (await createOrganization(owner.id, { name: `${RUN}-Green` })).id;
  partnerId = (await createOrganization(partnerOwner.id, { name: `${RUN}-Partner` })).id;
  await prisma.organizationMembership.createMany({
    data: [
      { organizationId, userId: admin.id, role: OrganizationRole.ADMIN },
      { organizationId, userId: member.id, role: OrganizationRole.MEMBER },
    ],
  });
  await prisma.organizationCategory.create({ data: { organizationId, categoryId } });
  dataOf(await api("POST", `/organizations/${organizationId}/service-areas`, owner.token, { name: "Pune", area: { type: "Polygon", coordinates: [PUNE_SQUARE] } }));
});

after(async () => {
  await server.close();
  await cleanupRun(RUN);
  await prisma.$disconnect();
});

describe("organization management", () => {
  test("managers edit the profile; members cannot", async () => {
    const updated = dataOf<{ name: string; description: string }>(
      await api("PATCH", `/organizations/${organizationId}`, admin.token, { description: "Keeps Pune green" })
    );
    assert.equal(updated.description, "Keeps Pune green");
    assertError(await api("PATCH", `/organizations/${organizationId}`, member.token, { name: "Hijacked" }), 403, "FORBIDDEN");
  });

  test("role changes: only owners touch OWNER, and the last owner stays", async () => {
    assertError(await api("PATCH", `/organizations/${organizationId}/members/${member.id}`, admin.token, { role: "OWNER" }), 403, "FORBIDDEN");
    assertError(await api("PATCH", `/organizations/${organizationId}/members/${owner.id}`, admin.token, { role: "MEMBER" }), 403, "FORBIDDEN");
    assertError(await api("PATCH", `/organizations/${organizationId}/members/${owner.id}`, owner.token, { role: "ADMIN" }), 409, "LAST_OWNER");
    assertError(await api("DELETE", `/organizations/${organizationId}/members/${owner.id}`, owner.token), 409, "LAST_OWNER");

    const promoted = dataOf<Membership>(await api("PATCH", `/organizations/${organizationId}/members/${member.id}`, admin.token, { role: "COORDINATOR" }));
    assert.equal(promoted.role, "COORDINATOR");
    dataOf(await api("PATCH", `/organizations/${organizationId}/members/${member.id}`, admin.token, { role: "MEMBER" }));
  });

  test("removing a member drops their teams and access; re-adding restores them", async () => {
    const team = dataOf<{ id: string }>(await api("POST", `/organizations/${organizationId}/teams`, owner.token, { name: "Squad" }));
    const membership = await prisma.organizationMembership.findFirstOrThrow({ where: { organizationId, userId: member.id } });
    dataOf(await api("POST", `/organizations/${organizationId}/teams/${team.id}/members`, owner.token, { membershipId: membership.id }));

    assert.equal((await api("DELETE", `/organizations/${organizationId}/members/${member.id}`, admin.token)).status, 204);
    assert.equal(await prisma.teamMembership.count({ where: { membershipId: membership.id } }), 0);
    assertError(await api("GET", `/organizations/${organizationId}/categories`, member.token), 403, "FORBIDDEN");
    assertError(await api("DELETE", `/organizations/${organizationId}/members/${member.id}`, admin.token), 404, "MEMBER_NOT_FOUND");

    const back = dataOf<Membership>(await api("POST", `/organizations/${organizationId}/members`, admin.token, { email: member.email }));
    assert.equal(back.id, membership.id);
    assert.equal(back.role, "MEMBER");
  });

  test("anyone can leave; outsiders cannot remove members", async () => {
    assertError(await api("DELETE", `/organizations/${organizationId}/members/${member.id}`, outsider.token), 403, "FORBIDDEN");
    assert.equal((await api("DELETE", `/organizations/${organizationId}/members/${member.id}`, member.token)).status, 204);
    dataOf(await api("POST", `/organizations/${organizationId}/members`, owner.token, { email: member.email }));
  });

  test("teams: rename, duplicate names, remove members, deactivate", async () => {
    const a = dataOf<{ id: string }>(await api("POST", `/organizations/${organizationId}/teams`, owner.token, { name: "Alpha" }));
    dataOf(await api("POST", `/organizations/${organizationId}/teams`, owner.token, { name: "Beta" }));
    assert.equal(dataOf<{ name: string }>(await api("PATCH", `/organizations/${organizationId}/teams/${a.id}`, admin.token, { name: "Alpha Prime" })).name, "Alpha Prime");
    assertError(await api("PATCH", `/organizations/${organizationId}/teams/${a.id}`, admin.token, { name: "Beta" }), 409, "TEAM_NAME_TAKEN");

    const membership = await prisma.organizationMembership.findFirstOrThrow({ where: { organizationId, userId: admin.id } });
    dataOf(await api("POST", `/organizations/${organizationId}/teams/${a.id}/members`, owner.token, { membershipId: membership.id }));
    assert.equal((await api("DELETE", `/organizations/${organizationId}/teams/${a.id}/members/${membership.id}`, owner.token)).status, 204);
    assert.equal(await prisma.teamMembership.count({ where: { teamId: a.id } }), 0);

    assert.equal(dataOf<{ isActive: boolean }>(await api("PATCH", `/organizations/${organizationId}/teams/${a.id}`, owner.token, { isActive: false })).isActive, false);
  });

  test("only owners deactivate and reactivate the organization", async () => {
    assertError(await api("POST", `/organizations/${partnerId}/deactivate`, owner.token), 403, "FORBIDDEN");
    const org = await createOrganization(owner.id, { name: `${RUN}-Temp` });
    await prisma.organizationMembership.create({ data: { organizationId: org.id, userId: admin.id, role: OrganizationRole.ADMIN } });
    assertError(await api("POST", `/organizations/${org.id}/deactivate`, admin.token), 403, "FORBIDDEN");
    assert.equal(dataOf<{ isActive: boolean }>(await api("POST", `/organizations/${org.id}/deactivate`, owner.token)).isActive, false);
    const mine = dataOf<{ organization: { id: string } }[]>(await api("GET", "/organizations", owner.token));
    assert.ok(!mine.some((m) => m.organization.id === org.id));
    assert.equal(dataOf<{ isActive: boolean }>(await api("POST", `/organizations/${org.id}/reactivate`, owner.token)).isActive, true);
  });
});

describe("events", () => {
  const startsAt = new Date(Date.now() + 86_400_000).toISOString();

  test("drafts are private to the host until published", async () => {
    const draft = dataOf<{ id: string; status: string }>(
      await api("POST", "/events", owner.token, { organizationId, title: "Lake cleanup", startsAt, draft: true })
    );
    assert.equal(draft.status, "DRAFT");
    assertError(await api("GET", `/events/${draft.id}`, outsider.token), 404, "EVENT_NOT_FOUND");
    assert.equal(dataOf<{ id: string }>(await api("GET", `/events/${draft.id}`, member.token)).id, draft.id);
    assert.ok(!dataOf<{ id: string }[]>(await api("GET", "/events", outsider.token)).some((e) => e.id === draft.id));
    assert.ok(dataOf<{ id: string }[]>(await api("GET", `/events?organizationId=${organizationId}`, member.token)).some((e) => e.id === draft.id));
    assertError(await api("GET", `/events?organizationId=${organizationId}`, outsider.token), 403, "FORBIDDEN");
    assertError(await api("POST", `/events/${draft.id}/participation-requests`, partnerOwner.token, { organizationId: partnerId }), 409, "EVENT_NOT_ACTIVE");

    assert.equal(dataOf<{ status: string }>(await api("POST", `/events/${draft.id}/publish`, owner.token)).status, "ACTIVE");
    assertError(await api("POST", `/events/${draft.id}/publish`, owner.token), 409, "EVENT_NOT_DRAFT");
  });

  test("removing a participant revokes access; they may ask again", async () => {
    const event = dataOf<{ id: string }>(await api("POST", "/events", owner.token, { organizationId, title: "Bin drive", startsAt }));
    dataOf(await api("POST", `/events/${event.id}/participation-requests`, partnerOwner.token, { organizationId: partnerId }));
    dataOf(await api("POST", `/events/${event.id}/participations/${partnerId}/approve`, owner.token));
    dataOf(await api("POST", "/reports", reporter.token, { title: "Event bin", description: "Full", categoryId, location: SPOT, eventId: event.id }));
    assert.equal(dataOf<unknown[]>(await api("GET", `/events/${event.id}/reports`, partnerOwner.token)).length, 1);

    assertError(await api("POST", `/events/${event.id}/participations/${partnerId}/remove`, partnerOwner.token), 403, "FORBIDDEN");
    assert.equal(dataOf<{ status: string }>(await api("POST", `/events/${event.id}/participations/${partnerId}/remove`, owner.token)).status, "REMOVED");
    assertError(await api("GET", `/events/${event.id}/reports`, partnerOwner.token), 403, "FORBIDDEN");
    assert.ok((await notificationsOf(partnerOwner)).some((n) => n.type === "EVENT_PARTICIPATION_REMOVED"));
    assertError(await api("POST", `/events/${event.id}/participations/${partnerId}/remove`, owner.token), 409, "PARTICIPATION_NOT_ACTIVE");

    assert.equal(dataOf<{ status: string }>(await api("POST", `/events/${event.id}/participation-requests`, partnerOwner.token, { organizationId: partnerId })).status, "PENDING");
  });

  test("cancelling tells participants and stops new reports and edits", async () => {
    const event = dataOf<{ id: string }>(await api("POST", "/events", owner.token, { organizationId, title: "Park day", startsAt }));
    dataOf(await api("POST", `/events/${event.id}/participation-requests`, partnerOwner.token, { organizationId: partnerId }));
    assert.equal(dataOf<{ status: string }>(await api("POST", `/events/${event.id}/cancel`, owner.token)).status, "CANCELLED");
    assert.ok((await notificationsOf(partnerOwner)).some((n) => n.type === "EVENT_CANCELLED"));
    assertError(await api("POST", "/reports", reporter.token, { title: "Late", description: "x", categoryId, location: SPOT, eventId: event.id }), 409, "EVENT_NOT_ACTIVE");
    assertError(await api("PATCH", `/events/${event.id}`, owner.token, { title: "Renamed" }), 409, "EVENT_NOT_EDITABLE");
    assertError(await api("POST", `/events/${event.id}/cancel`, owner.token), 409, "EVENT_NOT_CANCELLABLE");
  });
});

describe("report editing and corrections", () => {
  test("the submitter edits with the current version; stale versions conflict", async () => {
    const report = await newReport();
    const edited = dataOf<Report>(
      await api("PATCH", `/reports/${report.id}`, reporter.token, { expectedVersion: report.version, title: "Overflowing bin at gate", location: { lat: 18.521, lng: 73.857 } })
    );
    assert.equal(edited.title, "Overflowing bin at gate");
    assert.equal(edited.version, report.version + 1);
    assert.ok(Math.abs(edited.location.lat - 18.521) < 1e-9);

    assertError(await api("PATCH", `/reports/${report.id}`, reporter.token, { expectedVersion: report.version, title: "Stale" }), 409, "REPORT_VERSION_CONFLICT");
    assertError(await api("PATCH", `/reports/${report.id}`, outsider.token, { expectedVersion: edited.version, title: "Not mine" }), 404, "REPORT_NOT_FOUND");
    assertError(await api("PATCH", `/reports/${report.id}`, reporter.token, { expectedVersion: edited.version }), 422, "VALIDATION_FAILED");

    const history = dataOf<{ action: string; reason: string; details?: Record<string, { from: unknown; to: unknown }> }[]>(
      await api("GET", `/reports/${report.id}/history`, reporter.token)
    );
    assert.equal(history.at(-1)?.action, "EDITED");
    assert.match(history.at(-1)!.reason, /title, location/);
    // The edit history now carries a per-field diff.
    assert.deepEqual(history.at(-1)!.details, {
      title: { from: "Overflowing bin", to: "Overflowing bin at gate" },
      location: { from: { lat: 18.5204, lng: 73.8567 }, to: { lat: 18.521, lng: 73.857 } },
    });

    dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));
    assertError(await api("PATCH", `/reports/${report.id}`, reporter.token, { expectedVersion: edited.version + 1, title: "Too late" }), 409, "REPORT_NOT_EDITABLE");
  });

  test("verifiers correct category/location with a reason before verifying", async () => {
    const report = await newReport("Dark street");
    dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));
    assertError(await api("POST", `/reports/${report.id}/correct`, reporter.token, { categoryId: otherCategoryId, reason: "x x" }), 403, "FORBIDDEN");
    assertError(await api("POST", `/reports/${report.id}/correct`, verifier.token, { categoryId: otherCategoryId }), 422, "VALIDATION_FAILED");

    const corrected = dataOf<Report>(await api("POST", `/reports/${report.id}/correct`, verifier.token, { categoryId: otherCategoryId, reason: "It is a streetlight" }));
    assert.equal(corrected.categoryId, otherCategoryId);
    assert.equal(corrected.version, report.version + 2);
    const history = dataOf<{ action: string; reason: string }[]>(await api("GET", `/reports/${report.id}/history`, reporter.token));
    assert.equal(history.at(-1)?.action, "CORRECTED");
    assert.match(history.at(-1)!.reason, /category: It is a streetlight/);
    assert.ok((await notificationsOf(reporter)).some((n) => n.type === "REPORT_CORRECTED" && n.reportId === report.id));

    dataOf(await api("POST", `/reports/${report.id}/verify`, verifier.token));
    assertError(await api("POST", `/reports/${report.id}/correct`, verifier.token, { location: SPOT, reason: "Moved" }), 409, "REPORT_NOT_CORRECTABLE");
  });
});

describe("following reports", () => {
  test("viewers can follow, get updates, and unfollow; others cannot follow", async () => {
    const report = await newReport("Broken bench");
    dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));
    dataOf(await api("POST", `/reports/${report.id}/verify`, verifier.token)); // offered to the organization

    assertError(await api("PUT", `/reports/${report.id}/subscription`, outsider.token), 404, "REPORT_NOT_FOUND");
    assert.equal((await api("PUT", `/reports/${report.id}/subscription`, member.token)).status, 204);
    assert.equal((await api("PUT", `/reports/${report.id}/subscription`, member.token)).status, 204); // idempotent
    assert.equal(dataOf<Report>(await api("GET", `/reports/${report.id}`, member.token)).isSubscribed, true);

    dataOf(await api("POST", `/reports/${report.id}/comments`, reporter.token, { body: "Still broken" }));
    const updates = (await notificationsOf(member)).filter((n) => n.reportId === report.id);
    assert.ok(updates.some((n) => n.type === "REPORT_COMMENT" && n.title.startsWith("New comment on")));

    assert.equal((await api("DELETE", `/reports/${report.id}/subscription`, member.token)).status, 204);
    assert.equal(dataOf<Report>(await api("GET", `/reports/${report.id}`, member.token)).isSubscribed, false);
  });
});

describe("claim maintenance job", () => {
  test("expires overdue claims and reminds once before the deadline", async () => {
    const team = await prisma.team.create({ data: { organizationId, name: `Maint ${Date.now()}`, createdByUserId: owner.id } });
    const membership = await prisma.organizationMembership.findFirstOrThrow({ where: { organizationId, userId: member.id } });
    await prisma.teamMembership.create({ data: { teamId: team.id, organizationId, membershipId: membership.id } });

    const claimFresh = async (title: string) => {
      const report = await newReport(title);
      dataOf(await api("POST", `/reports/${report.id}/start-review`, verifier.token));
      dataOf(await api("POST", `/reports/${report.id}/verify`, verifier.token));
      return dataOf<{ id: string }>(await api("POST", `/reports/${report.id}/assignments/claim`, owner.token, { teamId: team.id }));
    };
    const overdue = await claimFresh("Overdue claim");
    const soon = await claimFresh("Due soon claim");
    await prisma.assignment.update({ where: { id: overdue.id }, data: { startDeadlineAt: new Date(Date.now() - 60_000) } });
    await prisma.assignment.update({ where: { id: soon.id }, data: { startDeadlineAt: new Date(Date.now() + 60 * 60_000) } });

    await runClaimMaintenance();
    assert.equal((await prisma.assignment.findUniqueOrThrow({ where: { id: overdue.id } })).status, "EXPIRED");
    assert.ok((await prisma.assignment.findUniqueOrThrow({ where: { id: soon.id } })).reminderSentAt);
    assert.ok((await notificationsOf(owner)).some((n) => n.type === "ASSIGNMENT_EXPIRED"));
    const reminders = (await notificationsOf(member)).filter((n) => n.type === "ASSIGNMENT_START_REMINDER");
    assert.equal(reminders.length, 1);

    await runClaimMaintenance();
    assert.equal((await notificationsOf(member)).filter((n) => n.type === "ASSIGNMENT_START_REMINDER").length, 1);
  });
});

describe("cursor pagination", () => {
  test("pages through reports without gaps or repeats", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `/reports?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const result: { items: Report[]; nextCursor: string | null } = dataOf(await api("GET", query, reporter.token));
      assert.ok(result.items.length <= 2);
      seen.push(...result.items.map((r) => r.id));
      cursor = result.nextCursor;
    } while (cursor);
    const all = await prisma.report.count({ where: { submittedByUserId: reporter.id } });
    assert.equal(seen.length, all);
    assert.equal(new Set(seen).size, all);
    assertError(await api("GET", "/reports?cursor=bm9wZQ", reporter.token), 422, "INVALID_CURSOR");
  });

  test("notifications page the same way", async () => {
    const first = dataOf<{ items: { id: string }[]; nextCursor: string | null }>(await api("GET", "/notifications?limit=1", reporter.token));
    assert.equal(first.items.length, 1);
    assert.ok(first.nextCursor);
    const second = dataOf<{ items: { id: string }[] }>(await api("GET", `/notifications?limit=1&cursor=${first.nextCursor}`, reporter.token));
    assert.notEqual(second.items[0]?.id, first.items[0]?.id);
  });
});
