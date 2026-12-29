# OpenField backend: core functionality and decisions

A running log of what each feature does and why it was built that way.
Update it in the same change as the code. Newest feature first.

**Stage: MVP.** Build the simplest version that works; each section lists what
is deliberately postponed under *Upgrade later*. **Upgrades are only done after
asking the product owner.**

### Accepted MVP simplifications (confirmed 2026-11-28)

- ~~Photos and evidence are stored as URLs; no upload service.~~ Upgraded in §9 (S3 uploads; URLs still accepted).
- ~~Lists return the newest results with a `limit`, not cursor pagination.~~ Reports and notifications page with cursors (§11); other lists still use `limit`.
- ~~No endpoint for the reporter to edit a submitted report.~~ Added in §11.
- Reports require sign-in; no guest reports.
- ~~Events are only ACTIVE or COMPLETED (no DRAFT/CANCELLED).~~ DRAFT and CANCELLED added in §11.

**Stack:** Node, Express 5, TypeScript (strict), PostgreSQL 18 on Neon with
PostGIS 3.6, Prisma 7 with `@prisma/adapter-pg`, zod 4, `node:test` + tsx.

---

## Project-wide conventions

| Topic | Decision | Why |
|---|---|---|
| Integrity rules | Put rules that must always hold in PostgreSQL (FK, CHECK, triggers). Services do the write and translate the rejection. | A rule in app code can be bypassed by a script, a second service or a race. The database sees every write. |
| Errors | Services throw `new Error("CODE")`. `src/middleware/error-handler.ts` maps each code to status + message. Controllers have no try/catch. | One table decides what clients see. Express 5 forwards async errors automatically. |
| Error shape | `{ success: false, code, message }`; zod errors add `errors`. | Clients branch on `code`, never on message text. |
| Validation | zod `.parse` in the controller → 422 `VALIDATION_FAILED`. Malformed JSON → 400 `INVALID_JSON`. | Reject bad input before any query runs. |
| Reading DB errors | `src/lib/prisma-errors.ts` reads SQLSTATE/message from `meta.driverAdapterError.cause`. Model queries report P2039, `$queryRaw` reports P2010. | Driver adapters wrap raw PostgreSQL errors; this is the one place that knows the shape. |
| Soft deletes | Capabilities and service areas set `isActive = false`; DELETE endpoints are idempotent (204 every time). | Keeps history, allows reactivation, safe to retry. |
| Tenant scoping | Every write to an org-owned row filters by `organizationId` as well as the row id. | Knowing another org's id must not be enough to change its data. |
| Migrations | Never edit an applied migration. Generate SQL with `prisma migrate diff --from-config-datasource`, add hand-written SQL (CHECKs, triggers) below it, apply with `prisma migrate deploy`, then confirm the same diff prints an empty migration. Never `migrate dev` (no shadow DB; it can offer a reset). Each migration documents its rollback. | Neon is the only database; it must never be reset. |
| Raw SQL | Only `$queryRaw` tagged templates. Never `$queryRawUnsafe` with user data. | Tagged templates turn every value into a bind parameter. |
| Tests | `npm test` (unit, no DB), `npm run test:db` (real Neon, serial), `npm run test:all`. Test rows use `test-*` prefixes / `@openfield.test` and are deleted in `after()`. | Constraints and triggers can only be proven against PostgreSQL. |

---

## 17. Resend email, verified-email report gate, and guest reporting (2026-12-30)

**What it does**
- **Resend email provider.** `src/lib/mailer.ts` sends outgoing mail (verification links, password resets, invitations, report updates, guest confirmations) via the Resend REST API (`fetch` to `https://api.resend.com/emails`, zero new dependencies) when `RESEND_API_KEY` is set. Falls back to `SMTP_URL` and then the server console for local dev. `Mail` now also accepts optional `html`.
- **Verified email required for signed-in reports.** `POST /api/v1/reports` rejects signed-in users whose `emailVerifiedAt` is null with 403 `EMAIL_NOT_VERIFIED`. `/reports/new` shows a verification-required notice with a resend button instead of the form.
- **Guest reporting with email verification.** Guests submit independent reports (no `eventId`) at `/reports/guest` (`POST /api/v1/reports/guest`), including direct-to-storage image uploads via public `POST /api/v1/uploads/guest` (isolated under `uploads/guest/`). Submissions are staged in `GuestReportSubmission` and nothing enters `Report` until the guest opens the emailed confirmation link (`POST /api/v1/reports/guest/confirm`). Published guest reports have `submittedByUserId = NULL`, `eventId = NULL`, `guestEmail`, optional `guestName`, and `ReportHistory.actorUserId = NULL`. Subsequent `EMAILED` status updates go straight to `guestEmail`.

Migration `20261230010000_add_guest_reporting`: makes `Report.submittedByUserId` and `ReportHistory.actorUserId` nullable, adds `Report.guestEmail` / `Report.guestName` and table `GuestReportSubmission`, with CHECK constraints (`Report_reporter_check`, `Report_guest_independent_check`, `Report_guest_email_lowercase_check`, `GuestReportSubmission_email_lowercase_check`, `GuestReportSubmission_confirmed_report_check`).

Public endpoints added: `GET /api/v1/categories/public`, `POST /api/v1/uploads/guest`, `POST /api/v1/reports/guest`, `POST /api/v1/reports/guest/confirm`.

**Tests:** `tests/unit/mailer.test.ts` (Resend payload/errors), `tests/unit/storage.test.ts` (guest key isolation), `tests/db/reports.test.ts` (`EMAIL_NOT_VERIFIED`), `tests/db/guest-reports.test.ts` (staging, confirmation, single-use, expiry, update emails, spoofed user key).

---

## 16. MVP completion: distance matching, edit diff, team capacity, opportunity status, collaborator work, org-match emails

**What it does**
- **Distance-based matching.** `findOrganizationsServing` (the report matching query) now also matches when an active service area comes within a radius of the point (`ST_DWithin`), not only when it covers the point (`ST_Covers`). Default radius 5 km, overridable with a `radiusMeters` parameter.
- **Per-field edit diff.** `ReportHistory` has a new nullable `details` jsonb column. `EDITED` rows (report edits by the submitter) store `{ "<field>": { from, to } }` for the fields that actually changed (title, description, category, location, added media). The previous `reason` is unchanged.
- **Team capacity.** `Team.maxActiveAssignments` (null = unlimited). Claiming or transferring an assignment into a team that already has that many active (not ended) assignments fails with `TEAM_CAPACITY_EXCEEDED` (409).
- **Opportunity status.** `ReportOpportunity` has a new `status` (`OPEN | VIEWED | DECLINED`). Listing an organization's opportunities (`GET /reports/opportunities?organizationId=`) returns only the still-OPEN rows and then marks them VIEWED. `POST /reports/opportunities/:reportId/:organizationId/decline` (a member of that organization) marks the offer DECLINED; the row is kept.
- **Collaborator work permissions.** Members of an organization with an ACCEPTED collaboration on an assignment may now start and complete that assignment (they could already view and comment on it).
- **Org-match report emails.** When an independent report is verified and matched to organizations, the matched organizations' managers (via `organizationUserIds`) get an email after commit, but only if their address is verified and they did not turn emails off in account settings.

**Tests:** `tests/db/service-areas.test.ts` (distance matching), `tests/db/everyday.test.ts` (edit diff), `tests/db/assignments.test.ts` (team capacity, opportunity status, org-match email), `tests/db/collaboration.test.ts` (collaborator work).

---

## 15. MVP core: event places, leaving events, invitations, report emails (2026-12-17)

**What it does**
- **Event meeting points.** An event can have a point on the map and a place
  name. Hosts set it when creating the event or later; the event page shows a
  map and a directions link. The feed (signed-in and public) now lists
  upcoming events *near the chosen point* instead of the first five anywhere.
- **Leaving an event.** A participating organization's owners/admins can
  withdraw a pending request or leave an approved participation
  (`WITHDRAWN`). The host is notified; access to the event's reports ends at
  once. Asking again reopens the request as PENDING.
- **Email invitations.** Owners/admins invite by email, including people with
  no account. The link opens `/invitations/accept`, which sends new people to
  sign up (email prefilled, then back) and lets them accept.
- **Report update emails.** The reporter and followers get an email for the
  updates they act on or wait for: more information requested, verified,
  rejected, duplicate, taken on, work completed, resolved, reopened. They can
  turn them off in Account settings.

Migration `20261216090000_add_mvp_core` (additive): `Event.location`
(geography point, GiST index) and `Event.locationName` with a CHECK that a name
needs a point; enum value `ParticipationStatus.WITHDRAWN`; table
`OrganizationInvitation` (CHECKs: lower-case email, never OWNER, accepted xor
revoked); `User.emailNotifications` (default true). Rollback notes in the file;
the enum value cannot be dropped.

| Method | Path | Who |
|---|---|---|
| POST / PATCH | `/events`, `/events/:id` | `location`, `locationName`; `location: null` clears both |
| POST | `/events/:id/participations/:orgId/withdraw` | managers of the participating org |
| GET | `/events/:id/my-participations` | signed in; your organizations' rows |
| GET / POST | `/organizations/:id/invitations` | owners/admins |
| DELETE | `/organizations/:id/invitations/:invitationId` | owners/admins; idempotent |
| POST | `/invitations/preview` | public; `{ token }` |
| POST | `/invitations/accept` | signed in; email must match |
| PATCH | `/auth/me` | now also `emailNotifications` |

**Decisions**
- **Location stays in PostGIS, like reports.** Prisma can't map geography, so
  `event.service.ts` reads it with one raw query per list and merges it in
  (`withLocations`), and writes it with a status-guarded raw UPDATE. The point
  is written before the name, so the CHECK holds at every step.
- **Events without a point never appear as "nearby".** Old events keep
  working; hosts can add a point from the event page.
- **Withdraw is its own status**, not REMOVED, so the history shows who ended
  the participation. It reuses the same guarded update as removal.
- **Invitations store only a SHA-256 hash** of the token (like account tokens).
  Inviting the same address again revokes the earlier link. Accepting requires
  the signed-in user's email to match, so a forwarded link is useless to
  others; following it proves the address, so the user is marked verified.
  `accountExists` in the preview is only visible to whoever holds the link.
- **The web app invites instead of adding directly.** `POST .../members` still
  works for API clients, but the UI always sends an invite, so people agree
  to join.
- **Emails go out after commit.** `afterCommit()` in `lib/realtime.ts` (the
  queue behind live updates) now takes any callback, so a rolled-back change
  never sends mail. Recipients: verified addresses with `emailNotifications`
  on. Comments, "under review" and corrections stay in-app only, to keep
  email rare.
- The demo seed adds one upcoming event with a meeting point.

**Upgrade later (ask first):** HTML email templates and a real provider;
a digest instead of one email per update; email to organizations about new
reports in their area; showing nearby events on the landing page map; event
boundaries (areas, not just a point); resending an invitation without
replacing it.

## 14. Public landing page (2026-12-09)

**What it does:** `/` is now a public landing page (hero, the three core
features, a live "near you" map that needs no account, how it works, and
login / sign-up calls to action). The signed-in home feed moved to `/feed`.

| Method | Path | Who |
|---|---|---|
| GET | `/feed/public?lat&lng&radiusMeters` | public; same shape as `/feed` |

**Decisions**
- **Anonymous feed reuses `getFeed(null, …)`.** Same 30-day window, radius
  limits and hidden statuses. For visitors, locations are rounded to 3 decimal
  places (~100 m) and distances to 50 m so a pin can't point at a reporter's
  home; `isMine` and `canView` are always false, and nothing (description,
  photos, reporter) is exposed beyond the summary signed-in neighbours see.
- **Server-rendered for SEO.** The page is a server component, so crawlers
  get the content without running JavaScript. Only the header and the map are client
  components. Includes `metadata` (title, description, canonical, Open Graph,
  Twitter), JSON-LD (`WebSite`, `Organization`, `WebApplication`),
  `robots.txt`, `sitemap.xml`, a web manifest, an SVG favicon and a generated
  1200×630 social image (`app/opengraph-image.tsx`). One `h1`, an `h2` per
  section, alt text on every image.
- **App pages are `noindex`.** The root layout defaults to
  `robots: noindex`; `/`, `/login` and `/register` opt back in. App pages need
  a login and have nothing to index.
- **Home page accessible to everyone.** Signed-in and signed-out visitors
  can both view `/`; signing out returns users to `/`. When signed in, the
  landing header shows links to `/feed` and sign-out instead of log-in / sign-up.
- **Illustrations are hand-written SVGs** in `public/illustrations/` (sharp at
  any size, a few KB each, with `<title>` and CSS animations that respect
  `prefers-reduced-motion`). No external image hosts.
- **Layout split:** `AppShell` renders the app nav and centred column for
  every page except `/`, which draws its own full-width header and footer.
- `NEXT_PUBLIC_SITE_URL` (frontend) sets the canonical / sitemap / Open Graph
  origin; it defaults to `http://localhost:3000`.

**Upgrade later (ask first):** rate-limit `/feed/public` (it is the only
unauthenticated query that hits PostGIS); a public, indexable page per
neighbourhood or city for long-tail search; real photos of fixed issues once
reporters can opt in to sharing them.

## 13. Account basics (2026-12-07)

**What it does:** users edit their name, confirm their email address, change
it (confirmed by a link to the new address), change their password, reset a
forgotten one by email, see their signed-in devices, sign one out, or sign
out everywhere. Web pages: `/settings`, `/forgot-password`, `/reset-password`,
`/verify-email`, plus a "confirm your email" banner.

Migration `20261207090000_add_account_basics` (additive): `User.emailVerifiedAt`,
`User.tokenVersion`, `RefreshToken.userAgent`, table `AccountToken` with enum
`AccountTokenPurpose`. Existing users start unverified; the demo seed marks its
accounts verified.

| Method | Path | Who |
|---|---|---|
| GET / PATCH | `/auth/me` | signed in (name) |
| POST | `/auth/me/password` | signed in; `{ currentPassword, newPassword }` → `{ token }` |
| POST | `/auth/me/email` | signed in; `{ newEmail, currentPassword }` → 202 |
| POST | `/auth/me/verification-email` | signed in → 202 |
| POST | `/auth/verify-email` | public; `{ token }` (verify or email change) |
| POST | `/auth/forgot-password` | public; always 202 |
| POST | `/auth/reset-password` | public; `{ token, newPassword }` |
| GET | `/auth/sessions` | signed in; one entry per device, `current` flagged |
| DELETE | `/auth/sessions/:sessionId` | signed in |
| POST | `/auth/sessions/revoke-all` | signed in; sign out everywhere |

| Topic | Decision | Why |
|---|---|---|
| Revoking tokens | `User.tokenVersion` is embedded in every access/bearer token (`tv`). `requireAuth` and the socket handshake reject tokens with an older version (one primary-key lookup per request). Password change, reset and sign-out-everywhere bump it. | Bearer tokens last 7 days; without this a stolen token survived a password change. Old tokens without `tv` count as version 0, so nothing broke at deploy. |
| Email links | Random 32-byte tokens, stored hashed in `AccountToken`, single use (guarded update), expiry: verify 48 h, email change 24 h, reset 1 h. A new request replaces unused links of the same purpose. | Leaked database rows can't be replayed; double clicks can't use a link twice. |
| No enumeration | `forgot-password` answers 202 whether or not the address exists. | Attackers can't probe who is registered. (`register` still says "already registered", as before.) |
| Email change | Needs the current password; takes effect only when the link sent to the new address is opened; the old address gets a notice. | A hijacked session can't silently move the account. |
| Password change | Needs the current password; signs out all other devices; this device gets fresh cookies and a new bearer token; an email notice is sent. | Standard account-takeover hygiene. |
| Reset | Signs out every device and marks the email verified (the link proved access to the inbox). | |
| Verification policy | Unverified accounts are nudged (banner, resend) but **not blocked** from anything yet. | Blocking (e.g. reports need a verified email) is a product decision; ask before enforcing. |
| Sessions | One entry per refresh-token family, with the browser's user agent. Signing out one device stops it refreshing; its 15-minute access cookie runs out. "Everywhere" bumps `tokenVersion`, so access ends at once. | Cheap per-device revoke; instant global revoke. |
| Mail | `src/lib/mailer.ts`: SMTP via `SMTP_URL` (nodemailer), otherwise printed to the server console. Failures are logged, never fail the request. | Works locally with no mail provider. |

**Tests:** `tests/db/account.test.ts` (8): verification and single-use links,
resend replacing old links, rename, email change with confirmation and notice,
password change revoking other devices and tokens, reset (no email for unknown
addresses, single use, expiry), session list / revoke one / revoke all.
Browser-checked: register → banner → verify link → banner gone; account page;
reset link → signed out.

**Upgrade later (ask before…):** rate limits on login / forgot-password /
resend (with phase 7 hardening); requiring a verified email for reporting;
HTML email templates and a real provider (SES, Postmark…); account deletion and
data export; two-factor sign-in; showing IP/location in the session list.

---

## 12. API documentation (Swagger, 2026-12-07)

**What it does:** Swagger UI at `/api/docs` and the OpenAPI 3.1 document at
`/api/docs/openapi.json`, covering all 80 routes plus `/health`.

| Topic | Decision | Why |
|---|---|---|
| Source | `src/docs/openapi.ts`: one table of operations (summary, access, request schemas, success status). Request bodies and query parameters are generated from the same zod schemas the controllers validate with (`z.toJSONSchema`); the error-code table from the error handler's map. | Validation rules and error codes cannot drift from the docs. |
| Drift test | `tests/unit/openapi.test.ts` walks the mounted routers (`apiRouters` in `app.ts`) and fails if a route is undocumented, a documented route doesn't exist, or the documented access level differs from the route's middleware. | Adding an endpoint without documenting it breaks `npm test`. |
| Responses | Described in words plus the shared `Success` / `Error` envelopes, not full response schemas. | Response shapes come from Prisma/raw SQL and have no zod schema to generate from; hand-written ones would drift. |
| Auth in the UI | `bearerAuth` (paste the login `token`) and `cookieAuth` (`of_at`), `persistAuthorization` on. | Works for API clients and matches the web app's cookies. |
| Exposure | Served in every environment, without auth. | MVP; the API's rules are enforced server-side, so the schema is not a secret. |

**Upgrade later (ask before…):** typed response schemas (zod schemas for
responses, also used to strip fields), hiding `/api/docs` in production,
generating a typed client for the web app from the spec.

---

## 11. Everyday features (2026-12-06)

Gaps the product owner asked to close: organization management, event
lifecycle, report editing/corrections/following, a background job for
claims, pagination, and cookie sessions. One additive migration:
`20261206090000_add_everyday_features` (enum values `EventStatus.DRAFT`,
`EventStatus.CANCELLED`, `ParticipationStatus.REMOVED`; tables
`ReportSubscription`, `RefreshToken`; `Assignment.reminderSentAt`). Rollback is
documented in the migration; enum values cannot be dropped without recreating
the type.

### Organization management

| Method | Path | Who |
|---|---|---|
| PATCH | `/organizations/:id` | owner/admin: name, description |
| POST | `/organizations/:id/deactivate`, `/reactivate` | owner |
| PATCH | `/organizations/:id/members/:userId` | owner/admin: `{ role }` |
| DELETE | `/organizations/:id/members/:userId` | owner/admin, or the member themselves (leave) |
| PATCH | `/organizations/:id/teams/:teamId` | owner/admin: name, `isActive` |
| DELETE | `/organizations/:id/teams/:teamId/members/:membershipId` | owner/admin (idempotent) |

| Topic | Decision | Why |
|---|---|---|
| Owners | Only an owner grants/removes OWNER or changes/removes another owner. The last active owner cannot be demoted, removed or leave (`LAST_OWNER`). | Every organization keeps someone who can manage it. |
| Races | Role changes and removals lock the organization row (`FOR UPDATE`) before counting owners. | Two owners demoting each other at once cannot leave zero owners. |
| Removal | Membership becomes `REMOVED` (history keeps pointing at it); its team memberships are deleted. Re-adding the person reactivates the same row. | Keeps references valid; no duplicate memberships. |
| Teams | Can't be deactivated while they hold a CLAIMED/IN_PROGRESS assignment (`TEAM_HAS_ACTIVE_WORK`); duplicate names → `TEAM_NAME_TAKEN`. | Work never ends up with an inactive team. |
| Deactivation | Soft (`isActive = false`): hidden from "my organizations", pickers and matching; owner can reactivate. | Reversible; history intact. |

### Event lifecycle

`DRAFT → ACTIVE (publish) → COMPLETED`, and `DRAFT | ACTIVE → CANCELLED`.
`POST /events` takes `draft: true`; `POST /events/:id/publish`, `/cancel`;
`POST /events/:id/participations/:orgId/remove`; `GET /events?organizationId=`
lists all of an organization's events (members only).

| Topic | Decision | Why |
|---|---|---|
| Drafts | Visible only to host members; anyone else gets `EVENT_NOT_FOUND`. Not listed in `/events`. | A draft is not public yet. |
| Accepting | Reports and participation requests only while ACTIVE (unchanged rule). Details editable only in DRAFT/ACTIVE (`EVENT_NOT_EDITABLE`). | Finished events are history. |
| Cancel | Notifies pending/approved participants. Existing reports keep their own workflow. | Reports describe real problems regardless of the event. |
| Remove participant | PENDING/APPROVED → REMOVED; access to event reports and claiming stops immediately (both require APPROVED). The organization may ask again (host decides). | Same shape as REJECTED. |

### Reports: editing, corrections, following

| Method | Path | Who | Notes |
|---|---|---|---|
| PATCH | `/reports/:id` | submitter | `{ expectedVersion, title?, description?, categoryId?, location?, addMedia? }` while SUBMITTED. |
| POST | `/reports/:id/correct` | verifier | `{ categoryId?, location?, reason }` while SUBMITTED / UNDER_REVIEW / REOPENED. |
| PUT / DELETE | `/reports/:id/subscription` | anyone who can view the report | Follow / unfollow (idempotent). `GET /reports/:id` returns `isSubscribed`. |

| Topic | Decision | Why |
|---|---|---|
| Concurrency | Both lock the row and bump `version`. A submitter edit with a stale `expectedVersion` → 409 `REPORT_VERSION_CONFLICT`. | Optimistic concurrency from the design doc: never silently overwrite a reviewer's change. |
| Edit window | SUBMITTED only (including after "request information", which returns the report to SUBMITTED). | Once a reviewer is on it, changes go through corrections. |
| Corrections | Only before VERIFIED (matching uses category + location). Reason required, recorded as history action `CORRECTED`, submitter and followers notified. | Accountable changes; offers stay consistent. |
| Followers | `notifyReportFollowers` sends the submitter's wording to the submitter and neutral wording to subscribers, for status changes, comments, claims, completion and corrections. | One place decides who hears about a report. |

### Claim maintenance job

`src/lib/jobs.ts` runs `runClaimMaintenance()` every 5 minutes: on BullMQ
(repeatable job scheduler on the existing Redis) when `REDIS_URL` is set,
otherwise on an in-process timer.

| Topic | Decision | Why |
|---|---|---|
| Expiry | `UPDATE … WHERE status = 'CLAIMED' AND startDeadlineAt < now() RETURNING …` then notify the organization's coordinators. Lazy expiry on claim/start stays. | Coordinators learn the report is free; correctness never depends on the job running. |
| Reminders | Once, within 4 h of the deadline, to the team and coordinators. `reminderSentAt` is set in the same UPDATE that picks the rows. | No duplicate reminders even with several workers. |
| BullMQ | One scheduler id (`claim-maintenance`), so restarts and extra processes don't add duplicate schedules. | Exactly one run per interval across processes. |

### Cursor pagination

`GET /reports` → `{ items, nextCursor }`; `GET /notifications` → `{ items,
unread, nextCursor }`. Pass `?cursor=` from the previous page. Cursors are
base64url of `createdAt|id` (keyset on `(createdAt, id)`), invalid ones →
`INVALID_CURSOR`. The web app shows "Load more".

### Cookie sessions

| Topic | Decision | Why |
|---|---|---|
| Cookies | `of_at`: 15-minute JWT, httpOnly, SameSite=Lax, path `/`. `of_rt`: 30-day random token, httpOnly, path `/api/v1/auth`, stored as SHA-256. `Secure` in production. | Page scripts never see a token (XSS can't steal it); the refresh token only travels to auth endpoints. |
| Refresh | `POST /auth/refresh` rotates the refresh token (old row revoked, `replacedById` set). Presenting a revoked token revokes the whole family (`SESSION_REVOKED`). `POST /auth/logout` revokes the family and clears cookies. | Standard rotation with theft detection. |
| CSRF | SameSite=Lax plus a required `x-openfield-csrf: 1` header on cookie-authenticated writes (`CSRF_HEADER_MISSING` otherwise). | A cross-site form cannot set custom headers. |
| Bearer | `Authorization: Bearer` still works (login still returns `token`) for API clients, scripts and tests. | No breaking change for non-browser clients. |
| Sockets | Handshake accepts the cookie only from an origin in `CORS_ORIGINS` (or a token in `auth.token`). The web app reconnects after refreshing on `UNAUTHORIZED`. | Prevents cross-site WebSocket hijacking. |
| Web app | `api()` sends the CSRF header, refreshes once on 401 and retries; no token in localStorage. | Sessions last 30 days of activity without exposing tokens. |

**Tests:** `tests/db/everyday.test.ts` (15) and `tests/db/sessions.test.ts` (5).
Browser-checked: sign-in with cookies (no readable token), editing a
submitted report, live update over the cookie socket, adding a member and
changing their role.

**Upgrade later (ask before…):** organization ownership transfer flow and
member invitations by email; event locations; withdrawing a participation
request; per-field diff in edit history; cursor pagination for the remaining
lists; "sign out everywhere" and a session list; email/push delivery for
followers.

---

## 10. Home feed: what is happening nearby (2026-11-28)

**What it does:** the home page is now a feed of issues around the user:
counts for the area (need attention / being fixed / fixed), a map with the
search radius, recent reports with their latest activity and who is fixing
them, the organizations covering the spot, the user's own updates and active
events. The location is central Pune until the user shares theirs (remembered
in the browser); radius 1, 5, 10 or 25 km.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/v1/feed?lat&lng[&radiusMeters=5000]` | signed in | Radius 500–25 000 m. Returns `{ radiusMeters, days, stats, items[≤30], organizations, events }`. |

| Topic | Decision | Why |
|---|---|---|
| What is listed | Reports in the radius updated in the last 30 days, except REJECTED and DUPLICATE, newest activity first. Stats count the same set. | A feed is about what is going on now; rejected/duplicate rows are noise. |
| Exposure | Each item is a summary: title, category, status, distance, latest history action and time, and the organization holding or having completed the assignment. No description, photos or reporter. | Same line as duplicate suggestions (§9): enough to know what is happening around you; details stay behind the report access rules. |
| `canView` / `isMine` | Computed per item (own report, admin, or an involved organization/event via the same rules as `assertCanViewReport`); the web app only links items the user can open. | No dead links to 404 pages. |
| Coverage | `organizations` = active organizations whose active service area covers the point (`ST_Covers`). | Shows who a verified report here will be offered to. |
| Events | The next 5 active events (events have no location yet). | Gives the sidebar content without a schema change. |
| Live | The feed and "Your updates" reload when a notification arrives over the socket. No per-area room. | Cheap; a per-area channel is a later upgrade. |
| UI | Shared kit restyled in the existing emerald palette (rounded cards, sticky blurred nav with logo mark, Inter font, spinner, icon empty states). Overview maps no longer zoom on mouse wheel, so pages scroll normally. | The user asked for a more attractive app without changing the colours. |

**Tests:** `tests/db/feed.test.ts`: nearby vs far, rejected hidden, stats,
ordering, distance, latest action, no description, `canView`/`isMine` for a
neighbour, the reporter and an admin; radius validation.

**Upgrade later (ask before…):** event locations and nearby events;
photo thumbnails in the feed (needs a decision on public photos); per-area live
updates; "load more" pagination; following an area or category.

---

## 9. Upgrades: live updates, photo uploads, duplicate suggestions (2026-11-28)

Approved upgrades (product owner chose: Socket.IO + Redis, S3-compatible
storage, map + duplicate suggestions; not the offline mobile app or
hardening/CI yet).

### Live updates (Socket.IO + Redis)

**What it does:** notifications and report changes reach open browser tabs
immediately, replacing the 30-second unread poll. A report page refreshes
itself when anyone verifies, claims, starts, completes, transfers, invites,
comments, etc.

| Piece | Where |
|---|---|
| Socket server, auth, rooms, after-commit queue | `src/lib/realtime.ts` |
| Started on the HTTP server | `src/server.ts` |
| Client connection + hooks (`useRealtime`, `useWatchReport`) | `frontend/src/lib/realtime.tsx` |

| Topic | Decision | Why |
|---|---|---|
| Auth | JWT in the Socket.IO handshake (`auth.token`), verified like `requireAuth`; bad token → `connect_error` `UNAUTHORIZED`. | Same identity as REST; no cookies, so no cross-site socket hijacking. |
| Rooms | `user:<id>` joined on connect; `report:<id>` joined via `report:watch` only after `assertCanViewReport` (ack `true`/`false`). | A user only hears about reports they may already read. |
| Payload | Ids only (`notification` → type/title/reportId; `report:changed` → reportId). The client refetches over REST. | Authorization stays in one place (REST); nothing sensitive is broadcast; a missed event only means a stale view until the next fetch. |
| After commit | `transaction()` wraps `prisma.$transaction` with an `AsyncLocalStorage` queue. `notify()` and `pushReportChanged()` inside it are emitted only after commit and dropped on rollback. Outside a transaction they emit immediately. | Clients never hear about a change that rolled back. No signature changes to `notify`. |
| Redis | `@socket.io/redis-adapter` with `REDIS_URL`; without it Socket.IO runs in-process (warning logged). | Any backend process can reach any socket once there is more than one. Local dev and tests can still run single-process. |
| Transport | Browser connects straight to the backend (`NEXT_PUBLIC_REALTIME_URL`, WebSocket only). `CORS_ORIGINS` lists web origins (default `http://localhost:3000`). | The Next.js `/api` rewrite does not proxy WebSockets. |
| Reconnect | `useRealtime` handlers also run on reconnect; `useWatchReport` re-joins rooms on every `connect`. | Rooms are per connection; anything missed while offline is refetched. |

**Tests:** `tests/db/realtime-media-nearby.test.ts`: bad token refused;
notification pushed after commit and not after rollback; a viewer receives
`report:changed` and a non-viewer can neither watch nor receive it.

### Photo uploads (private S3-compatible bucket)

**What it does:** reporters and teams attach photos from their device. The
browser asks for a signed upload URL, PUTs the file straight to the bucket, and
sends the object key with the report or completion. Readers get short-lived
signed GET URLs. Pasted links still work.

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/v1/uploads` | signed in | Body `{ contentType: image/jpeg\|png\|webp }` → `{ key, uploadUrl, expiresInSeconds: 300, maxBytes }`. 503 `STORAGE_NOT_CONFIGURED` without `S3_BUCKET`. |
| — | `media: [{ key }]` or `[{ url }]` | | Accepted by `POST /reports` and `POST /assignments/:id/complete`. |

| Topic | Decision | Why |
|---|---|---|
| Schema | Migration `20261129090000_add_media_storage_key`: `ReportMedia.url` nullable, new unique `storageKey`, CHECK `ReportMedia_source_check` = exactly one of them. Rollback: drop CHECK/column, re-add NOT NULL on `url` (fails while key-only rows exist). | Additive; existing URL rows stay valid; a key can be attached once. |
| Key ownership | Keys are `uploads/<userId>/<uuid>.<ext>`; attaching checks the prefix and shape (`isOwnUploadKey`). | Knowing someone else's key must not let you attach (and so read) their file. |
| Size and type | A signed PUT cannot cap size, so attaching does `HeadObject` and rejects > 10 MB or a non-image type (`UPLOAD_TOO_LARGE`, `UPLOAD_INVALID`). | Checked before the row exists. |
| Reuse | A key already attached → 409 `UPLOAD_ALREADY_USED` (plus the unique index). | One object belongs to one report. |
| Reading | Detail responses replace `storageKey` with a 15-minute signed URL and add `uploaded: true`. | The bucket stays private; links expire. |
| Config | `S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT` + `S3_FORCE_PATH_STYLE` (MinIO/R2), credentials via `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` or the AWS default chain. The bucket must allow CORS `PUT` from the web origin. | Works with AWS S3, R2 or MinIO without code changes. |

| Type enforcement | The upload URL signs `Content-Type` (`signableHeaders`), so storage rejects a PUT with any other type (403). The attach-time `HeadObject` check stays as a second guard. | Found in testing: by default the presigner signs only `host`, and MinIO accepted a `text/plain` PUT. |
| Local dev | `npm run minio` (needs `brew install minio`) starts MinIO on :9000 (console :9001) with the `.env` AWS keys as root credentials, data in `backend/.minio-data/` (git-ignored), and creates `S3_BUCKET`. MinIO allows browser CORS from any origin. Also in `.claude/launch.json` as `minio`. | No cloud account needed to develop uploads. |

**Tests:** `tests/db/uploads.test.ts` (skipped without `S3_BUCKET`), against
MinIO: upload → attach → signed read returns the same bytes; unsigned read is
403; re-attach 409; another user's key, a never-uploaded key and an 11 MB file
are rejected; a PUT with the wrong content type is refused; GIF gets no URL.
Browser check: a PNG uploaded from the web app's origin straight to MinIO and
displayed through its signed URL.

### Duplicate suggestions and report map

**What it does:** while filling in a report, the reporter sees open reports of
the same category within 150 m (on the map and as a list). Verifiers see the
same candidates on a report under review with a one-click "Duplicate of this".
The reports page map colours markers by status and opens a report on click.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/v1/reports/nearby?lat&lng&categoryId[&excludeReportId]` | signed in | Up to 10, closest first: `{ id, title, status, createdAt, distanceMeters, location }`. |

| Topic | Decision | Why |
|---|---|---|
| Match rule | Same category, status open (SUBMITTED, UNDER_REVIEW, VERIFIED, RESOLUTION_PENDING, REOPENED), created in the last 30 days, `ST_DWithin(location, point, 150)` on geography. | Simple, explainable rule; uses the existing GiST index. No text similarity yet. |
| Exposure | Summary only (no description, media or reporter) to any signed-in user. | Enough to recognise the same issue; opening the report still goes through normal access checks. |

**Upgrade later (ask before…):** text similarity (trigram) and parent-category
matching for duplicates; a dedicated map page with clustering and filters;
image thumbnails/resizing and malware scanning for uploads; deleting orphaned
uploads; socket rate limits and presence; a toast UI for pushed notifications.

---

## 8. Web app (Next.js, 2026-11-28)

**What it does:** one responsive web app in `/frontend` for every role:
reporters submit and follow reports; platform admins review, verify and
resolve; organization members manage teams, categories, service areas, claim
opportunities, work on assignments, collaborate and run events.

**Run:** `npm --prefix backend run dev`, `npm --prefix backend run seed:demo`
(optional), `npm --prefix frontend run dev` → http://localhost:3000. Demo
accounts are listed in `backend/scripts/seed-demo.ts`.

| Decision | Alternatives considered | Reasoning |
|---|---|---|
| Next.js web app only (no React Native yet) | Mobile app; both | Chosen by the product owner. Responsive layout works in a phone browser for field users. |
| All pages are client components calling the API | Server components / server actions | Every page is per-user and permission-dependent; one data path (the REST API) keeps the backend the single source of truth. |
| Next.js **proxies** `/api/v1/*` to the backend (`BACKEND_URL`) | CORS on the backend | Same-origin requests, no CORS config, one URL in the browser. |
| JWT kept in `localStorage`; `GET /auth/me` on load | httpOnly cookie session | Matches the existing bearer-token API with no backend change. **Upgrade later:** cookie session (XSS-safer) and token refresh. |
| UI hides actions the user can't take, but never decides permissions | Client-side rules | The API enforces every rule; the UI shows the API's error message if it refuses. |
| Leaflet + OpenStreetMap tiles, circle markers, click-to-draw polygons | Google Maps / Mapbox; GeoJSON paste | Free, no API key. Circle markers avoid Leaflet's image-asset setup. |
| Notifications badge polls every 30 s | WebSocket / Socket.IO | Done in §9. |
| Tailwind with a few shared components (`components/ui.tsx`) | Component library | Small, no extra dependency to learn. |

Backend endpoints added for the web app: `GET /auth/me`, `GET /organizations`
(mine), `GET /organizations/:id` (members, teams, my role),
`GET /organizations/:id/assignments`, `GET /organizations/:id/other-organizations`,
and `POST /organizations/:id/members` accepting `email` as well as `userId`.

### Upgrade later (ask before doing any of these)

- httpOnly cookie sessions and token refresh.
- Real photo upload (camera) instead of URL fields.
- Transfer to teams of *other* organizations from the UI (the API supports it; the UI lists only your own teams).
- Mark-duplicate by picking from nearby reports instead of pasting an id.
- React Native field app with offline capture (roadmap phase 5).

---

## 7. Transfer, collaboration, comments, notifications (phases 3–4 core, 2026-11-28)

**What it does:**
- **Transfer:** a lead coordinator hands an active assignment to another
  eligible team (own or another organization). The old one ends as
  TRANSFERRED; the new CLAIMED one links back via `supersedesAssignmentId`.
- **Collaboration:** the lead organization invites another organization; its
  coordinator accepts/declines, then nominates one or more of its teams.
  Collaborators can view and comment on the report.
- **Comments:** anyone who can see a report can read and add comments.
- **Notifications:** stored rows, polled by the web app.

**Files:** migration `20261128230000_add_collaboration_comments_notifications`;
`src/modules/collaborations/*`, `src/modules/notifications/*`; transfer in
`assignment.service.ts`; comments in `report.service.ts`; tests
`tests/db/collaboration.test.ts` (7).

### API

| Method | Path | Who |
|---|---|---|
| POST | `/api/v1/assignments/:id/transfer` (`{ teamId }`) | coordinators of the lead organization |
| POST | `/api/v1/assignments/:id/collaborations` (`{ organizationId }`) | coordinators of the lead organization |
| GET | `/api/v1/collaborations?organizationId=` | members (invitations sent and received) |
| POST | `/api/v1/collaborations/:id/accept`, `/decline` | coordinators of the invited organization |
| POST | `/api/v1/collaborations/:id/teams` (`{ teamId }`) | coordinators of the invited organization |
| GET/POST | `/api/v1/reports/:id/comments` | anyone who can see the report |
| GET | `/api/v1/notifications?unreadOnly=&limit=` | own notifications + unread count |
| POST | `/api/v1/notifications/:id/read`, `/read-all` | own notifications |

### Decisions

| Decision | Alternatives considered | Reasoning |
|---|---|---|
| Transfer is one transaction: lock report, end old (TRANSFERRED), revoke its collaborations, create new CLAIMED with `supersedesAssignmentId` | Cancel + new claim | Design §6.6. The partial unique index still guarantees one active assignment. `supersedesAssignmentId` is unique, so a chain can't fork. |
| Transfer target must be a team whose organization could claim the report itself | Any team | Same eligibility rule as claiming; no back door. |
| Collaboration access tied to the assignment; transfer sets INVITED/ACCEPTED → REVOKED | Keep access | Design §7.3. |
| Nominated teams use **composite FKs** to both the collaboration and the team on `organizationId` | Service check | The database guarantees a nominated team belongs to the invited organization. |
| Collaborators can view + comment, not start/complete/transfer | Full team rights | Design §6.7: collaborators cannot replace the lead or transfer. Finer collaborator actions can come later. |
| Notifications written **in the same transaction** as the change, via `notify(tx, …)` | Outbox + worker | No notification for a change that rolled back, no extra infrastructure. |
| Who gets notified: reporter on every status change and claim; coordinators on opportunities and invitations; managers on participation requests/decisions; reporter on comments | Subscriptions table | Small fixed rules cover the MVP; `report_subscriptions` is an upgrade. |
| Notifications are polled | Socket.IO + Redis | Done in §9. |
| Comments are append-only | Edit/delete | Audit-friendly and simplest. |
| Prisma transaction limits raised (`maxWait` 10 s, `timeout` 20 s) in `src/lib/prisma.ts` | Defaults (2 s / 5 s) | Concurrent claims queue on a row lock over Neon's network latency; the defaults failed with P2028 under the race test. |

### Upgrade later (ask before doing any of these)

- Socket.IO realtime, Redis/BullMQ workers (expiry, reminders), outbox.
- `report_subscriptions`, email/push notifications.
- Collaborator work permissions (evidence, progress updates).

---

## 6. Distribution, assignments and resolution (Day 3, 2026-11-28)

**What it does:** this closes the end-to-end workflow from design doc §3.3:
submit → verify → offer to matching organizations → a team claims → starts
→ completes with evidence → a verifier resolves (or sends it back / reopens).

**Files:** migration `20261128210000_add_assignments`;
`src/modules/assignments/*`; changes in `report.service.ts` (matching on
verify, opportunities list, resolve/return/reopen, wider visibility);
`requireOrganizationCoordinator` in `organization.service.ts`; tests
`tests/db/assignments.test.ts` (12).

### API

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/reports/opportunities?organizationId=` | members of that organization |
| POST | `/api/v1/reports/:reportId/assignments/claim` (`{ teamId }`) | owner/admin/coordinator of the team's organization |
| GET | `/api/v1/reports/:reportId/assignments` | anyone who can see the report |
| POST | `/api/v1/assignments/:assignmentId/start` | org coordinators + members of the assigned team |
| POST | `/api/v1/assignments/:assignmentId/complete` (`{ note?, media? }`) | same |
| POST | `/api/v1/assignments/:assignmentId/cancel` | org coordinators |
| POST | `/api/v1/reports/:reportId/resolve` | platform admins |
| POST | `/api/v1/reports/:reportId/return-to-verified` (`{ reason }`) | platform admins |
| POST | `/api/v1/reports/:reportId/reopen` (`{ reason }`) | platform admins |

### Lifecycles

```
Assignment:  claim ─▶ CLAIMED ─start─▶ IN_PROGRESS ─complete─▶ COMPLETED
                         │ deadline missed ─▶ EXPIRED
                         └────── cancel ───────┴─────────────▶ CANCELLED

Report:  VERIFIED ─(team completes)─▶ RESOLUTION_PENDING ─resolve─▶ RESOLVED ─reopen─▶ REOPENED
             ▲                               │                                          │
             └──────── return-to-verified ───┘          (start-review / verify) ◀───────┘
```

### Decisions

| Decision | Alternatives considered | Reasoning |
|---|---|---|
| Opportunities are created **inside the verify transaction** (independent reports only) | Separate matching job / outbox | No extra infrastructure; a verified report is never left without its offers. Event reports are found through the event instead (§6.3). |
| `ReportOpportunity` is just `(reportId, organizationId, createdAt)` | Status column (notified/viewed/declined) | "Claimed" comes from assignments. Decline/viewed tracking isn't needed until notifications exist. |
| One active assignment per report: **partial unique index** on `reportId WHERE endedAt IS NULL` + CHECK (active status ⇔ `endedAt` null) | App-level check | Design §10.4. The database is the final guard: two simultaneous claims → one 201, one 409 (tested). Prisma ignores partial indexes, so no drift. |
| The claim also locks the report row (`FOR UPDATE`) | Index alone | The status check and the insert see the same report state; the index still catches anything that slips through. |
| Team ↔ organization enforced by a **composite FK** `(teamId, organizationId) → Team(id, organizationId)` | Service check only | An assignment can never point at another organization's team. |
| **Lazy expiry**: an overdue CLAIMED assignment becomes EXPIRED right before a claim or start that depends on it; the opportunities list treats it as free | Scheduled worker (design §6.5) | No background process to run or monitor in the MVP; behaviour seen by users is the same. |
| Start deadline is a fixed **24 hours** (`CLAIM_START_WINDOW_HOURS`) | Per-org/category setting | Simplest; one constant to change. |
| Who claims: owner/admin/**coordinator**. Who works: coordinators + **members of the assigned team** | Team leader only | Matches the design's actors (§4.1) without adding a leader-only rule yet. |
| Completion moves the report to RESOLUTION_PENDING in the same transaction, with history and evidence media | Two separate steps | Report and assignment can't disagree. |
| Completion evidence reuses `ReportMedia` (URLs) | Separate evidence table | Same accepted MVP simplification as report photos. |
| Organizations that were offered or worked on a report can view it | Lead org only | Needed to decide whether to claim; matches §4.3. |
| Cancel leaves the report VERIFIED and claimable | Return to review | Cancelling is about the team, not the issue. |

### Upgrade later (ask before doing any of these)

- Background worker for expiry and reminders; notifications to coordinators.
- Team capacity (`maxActiveAssignments`); decline/viewed tracking on opportunities.
- Distance-based matching (`ST_DWithin`) in addition to "area covers point".

---

## 5. Events, reports and verification (Day 2, 2026-11-28)

**What it does:**
- **Events:** an organization hosts an initiative (e.g. "Save Our Lake").
  Other organizations ask to join; the host approves or rejects them.
- **Reports:** a signed-in user reports an issue with a title, description,
  category, map point, optional event and photo URLs.
- **Verification:** a verifier reviews each report and verifies, rejects,
  asks for more information or marks it as a duplicate. Every step is
  recorded in the report's history.

**Files:** migration `20261128180000_add_events_and_reports`;
`src/modules/events/*`, `src/modules/reports/*`; tests
`tests/db/events.test.ts` (8), `tests/db/reports.test.ts` (12);
cleanup helper `tests/helpers/cleanup.ts`.

### API

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/events` | any signed-in user (active events) |
| POST | `/api/v1/events` | owner/admin of `organizationId` in body (becomes host) |
| GET | `/api/v1/events/:eventId` | any signed-in user |
| PATCH | `/api/v1/events/:eventId` | host owner/admin (title, description, dates) |
| POST | `/api/v1/events/:eventId/complete` | host owner/admin |
| POST | `/api/v1/events/:eventId/participation-requests` | owner/admin of the requesting org (`{ organizationId }`) |
| GET | `/api/v1/events/:eventId/participations` | host members |
| POST | `/api/v1/events/:eventId/participations/:organizationId/approve` or `/reject` | host owner/admin |
| GET | `/api/v1/events/:eventId/reports` | host members + members of APPROVED orgs |
| POST | `/api/v1/reports` | any signed-in user |
| GET | `/api/v1/reports?status=&limit=` | own reports; platform admins see all (review queue) |
| GET | `/api/v1/reports/:reportId` and `/history` | submitter, platform admins, event host/approved participants |
| POST | `/api/v1/reports/:reportId/start-review`, `/verify`, `/reject`, `/request-information`, `/mark-duplicate` | platform admins |

### Report lifecycle (implemented part)

```
SUBMITTED ──start-review──▶ UNDER_REVIEW ──verify──▶ VERIFIED
    ▲                          │  ├─reject (reason)──▶ REJECTED   (final)
    └──request-information─────┘  └─mark-duplicate──▶ DUPLICATE  (final)
```
`RESOLUTION_PENDING → RESOLVED → REOPENED` exist in the enum and arrive with
assignments on Day 3.

### Decisions

| Decision | Alternatives considered | Reasoning |
|---|---|---|
| Platform admins (`isPlatformAdmin`) act as verifiers | Separate verifier role | The design's "platform moderator / verifier" is a platform-level role; reusing the existing flag avoids a new role system for the MVP. |
| Status changes only through command endpoints, defined in one `TRANSITIONS` table | `PATCH status` | Design §7.3: clients never set protected status. One table makes the allowed moves easy to read and change. Unknown body fields such as `status` are ignored by zod. |
| Each command locks the report row (`SELECT … FOR UPDATE`), checks the status, updates it and writes history in **one transaction** | Optimistic `expectedVersion`; no locking | Two verifiers acting at once can't both win (tested: one 200, one 409). It's simpler than ETag handling. `version` is still incremented, so optimistic concurrency can be added later without a migration. |
| `reject` and `request-information` require a reason | Optional everywhere | The reporter needs to know why. |
| Duplicates stored as `Report.duplicateOfReportId` + CHECK (`status = DUPLICATE` ⇔ link set; never self) | `report_relationships` table (design §10.3) | A table is needed for RECURRENCE_OF/RELATED links. For the MVP only "duplicate of" exists, and one column + CHECK is enough. |
| `ReportHistory` (action, from/to status, reason, actor) written in the same transaction as each change | Outbox/event table | Gives the audit trail the design asks for, with no extra infrastructure. |
| Location `geography(Point, 4326)` + GiST index, written/read with raw SQL; returned as `{ lat, lng }` | GeoJSON Point | Same Prisma limitation as service areas. `{lat,lng}` is simpler for mobile clients. The GiST index is ready for Day 3 matching and duplicate suggestions. |
| Media = URL + optional content type, sent with the report (max 10, http/https only) | Upload intents + object storage (design §11.2) | No storage service yet. The table shape stays the same when real uploads arrive (the URL becomes a storage key). |
| "Category must be active" / "event must be ACTIVE" checked in the service when submitting | DB trigger | It's a rule about the action, not about stored data (same reasoning as capabilities). A tiny race with a simultaneous deactivation is acceptable. |
| A report the user can't see returns **404**, not 403 | 403 | Design §11.1: don't reveal that the report exists. |
| Event details are visible to any signed-in user | Only host/participants | Organizations must be able to find an event before asking to join. |
| Participation request is idempotent; a REJECTED org may ask again (back to PENDING) | Error on repeat | Safe retries; the host can reconsider. |
| Approve/reject use `updateMany … WHERE status = PENDING` | Read then write | The status guard makes the decision atomic without a lock. |
| The host never has a participation row | Insert host as APPROVED | Design §7.3: hosting and participation are stored separately. Event-report access checks both (`canViewEventReports`, one query). |
| Event dates `timestamptz`; CHECK `endsAt >= startsAt` | App-only check | zod checks on create; the DB check also covers partial edits that only send one date. |
| Event status `ACTIVE → COMPLETED` only | DRAFT/CANCELLED | Smallest set that's useful. Completing keeps all reports (§6.8). |
| Submitting requires sign-in | Guest submission | The design leaves the guest policy open; sign-in is simpler and avoids abuse handling for now. |

### Upgrade later (ask before doing any of these)

- Cursor pagination (now: `limit`, newest first, max 100).
- `expectedVersion` / ETag on report edits; a `PATCH /reports/:id` for the
  submitter (not built yet).
- Real media uploads (upload intents, object storage, image processing).
- Event boundaries (polygon), DRAFT/CANCELLED statuses, removing participants.
- Verifier corrections to location/category with a recorded reason.
- `report_relationships` (recurrence, related), duplicate suggestions by distance.
- Notifications, comments, subscriptions, outbox, idempotency keys.

---

## 4. Organization service areas (2026-11-28)

**What it does:** an organization declares the geographic areas it works in.
Report matching (Day 3) will call `findOrganizationsServing(point, categoryId)`
to find organizations that handle the report's category *and* cover its location.

**Files:** migration `20261128150000_add_service_areas`, model
`OrganizationServiceArea`, `organization.schema.ts` (GeoJSON schemas),
`organization.service.ts` (service-area section), controller/routes,
`tests/db/service-areas.test.ts` (17 tests).

### API

| Method | Path | Who | Result |
|---|---|---|---|
| GET | `/api/v1/organizations/:organizationId/service-areas` | active member | 200, active areas as GeoJSON |
| POST | same | owner/admin | 201, `{ name, area }` where `area` is GeoJSON Polygon or MultiPolygon |
| DELETE | `…/service-areas/:areaId` | owner/admin | 204, soft and idempotent |

### Decisions

| Decision | Alternatives considered | Reasoning |
|---|---|---|
| Column type `geography(MultiPolygon, 4326)` | `geometry` | Design doc §10.2. Geography works on the earth's surface in metres, so no projection maths. SRID 4326 is plain GPS lat/lng. |
| Store every area as MultiPolygon (`ST_Multi`) | Separate Polygon/MultiPolygon columns, or generic `geography` | One column type means one code path. The type modifier also makes PostgreSQL reject anything else. |
| Validity enforced by a **CHECK** (`ST_IsValid(area::geometry) AND NOT ST_IsEmpty(...)`) | Trigger; app-side check | A CHECK is enough: the rule only looks at the row itself (no other rows, no locking), unlike the category hierarchy, which needed triggers. Prisma ignores CHECKs, so no drift. |
| Two validation layers: zod first, then the DB CHECK | DB only | zod gives clear field-level 422s for wrong shapes, out-of-range coordinates, unclosed rings, 3D points. Only PostGIS can detect a self-intersecting ("bow-tie") polygon → `SERVICE_AREA_INVALID` 422. |
| Error mapping matches **only** SQLSTATE 23514 + the constraint name | Map any PostGIS error to 422 | Narrow matching means real bugs still surface as 500s instead of being disguised as user error. |
| Positions are strictly `[lng, lat]` 2-tuples | Accept optional altitude | The column is 2D; a 3D input would fail in PostGIS with an unclear error. |
| Max 10,000 positions per request | No cap | Stops a single request from storing an enormous polygon that is slow to validate and index. Raise if real city boundaries need more. |
| Raw SQL for anything touching `area` | Prisma client | Prisma cannot select or write `Unsupported` columns. Raw inserts also skip `@default(uuid())`/`@updatedAt`, so the service sets `id` (`randomUUID()`) and `updatedAt` (`now()`). |
| Soft delete via normal Prisma `updateMany` | Raw SQL | It doesn't touch `area`, so the typed client works and the `organizationId` filter is explicit. |
| Return `area` as GeoJSON (`ST_AsGeoJSON(...)::json`) | PostGIS hex (WKB) | Clients can draw GeoJSON directly. |
| GiST index on `area` + B-tree `(organizationId, isActive)` | — | GiST serves `ST_Covers` (verified with EXPLAIN: `Index Scan using "OrganizationServiceArea_area_idx"`); the B-tree serves "list this org's active areas". |
| `ST_Covers`, not `ST_Intersects`/`ST_Contains` | — | `ST_Covers` counts a point on the boundary as inside (tested), which is what "we serve this area" means. Holes are excluded (tested). |
| Matching includes **ancestor categories** (changed 2026-11-28): a capability on "Environment" covers a "Waste" report; not the reverse | Exact category only | Organizations shouldn't have to tick every subcategory. Done with a recursive CTE walking *up* from the report's category. Safe without extra checks: the hierarchy triggers guarantee no cycles, and "active ⇒ active parent" means only the starting category's `isActive` needs checking. |
| `EXISTS` over service areas | `JOIN` + `DISTINCT` | Overlapping areas would otherwise return the same org twice (tested). |
| Area deletion is soft; hard delete of an org is blocked (`ON DELETE RESTRICT`) | Cascade | Same rule as every other org-owned table; nothing disappears silently. |

### Upgrade later

- Distance-based matching (`ST_DWithin` with a radius), as the design allows.
- Editing an area in place (now: remove and add).

### Known limitations

- **Great-circle edges.** Geography connects corners along great circles, so a
  long east–west edge bows slightly toward the pole. Negligible at city scale;
  matters for country-sized boxes.
- **ST_IsValid is planar.** The CHECK validates the shape as flat lat/lng. Fine
  for city areas; shapes crossing the antimeridian (±180°) aren't supported.
- **Rollback** drops the table and every stored area (documented in the migration).

---

## 3. PostGIS (2026-11-28)

- Migration `20261128120000_enable_postgis`: `CREATE EXTENSION IF NOT EXISTS postgis` on Neon (3.6.4, installed in `public`).
- PostGIS creates `spatial_ref_sys` in `public`, so it's declared in `schema.prisma` with `@@ignore`. **If a drift check ever prints `DROP TABLE "spatial_ref_sys"`, don't run it.**
- Local Docker (`docker-compose.yml`, `postgis/postgis:18-3.6`, port 5433) is optional; development currently runs on Neon only.

---

## 2. Organization category capabilities + platform admin (2026-11-28)

**What it does:** an organization says which categories it handles
(GET/PUT/DELETE `/api/v1/organizations/:organizationId/categories/:categoryId`).
Platform admins manage the shared taxonomy (`/api/v1/categories`).

| Decision | Reasoning |
|---|---|
| PUT is an idempotent upsert that reactivates a removed capability | Safe to retry; no duplicate rows. |
| Only active categories can be **added** (`CATEGORY_INACTIVE` 422), checked in the service | It's a rule about the action, not about stored data. A category deactivated later keeps its capabilities, hidden from lists and matching, and they come back on reactivation. |
| `User.isPlatformAdmin`, granted only by `npm run admin:grant -- <email> [--revoke]` | No API path can make someone an admin. |
| `requirePlatformAdmin` re-reads the flag from the DB on each request | Revocation works immediately, without waiting for the JWT to expire (tested). |

---

## 1. Category hierarchy integrity (2026-11-27)

**What it does:** categories form a tree (e.g. Environment → Waste). PostgreSQL
guarantees, for every write from any client:

1. the parent exists (FK);
2. no cycles (CHECK for self-parent + recursive CTE in a trigger);
3. an active category has an active parent;
4. a category can't be deactivated while it has active children (no cascade).

| Decision | Reasoning |
|---|---|
| Triggers in migration `20261127201815_enforce_category_hierarchy` | The rules involve other rows, so a CHECK can't express them. |
| Trigger `WHEN` clauses use `IS DISTINCT FROM` | Renames and description edits fire no trigger at all (proven with EXPLAIN ANALYZE). |
| One-level checks for activation rules | By induction, "active ⇒ active parent" on every row covers the whole chain; no recursive query needed. |
| Concurrency: every hierarchy change updates one lock row (`CategoryHierarchyLock`) | Two simultaneous moves could otherwise each pass the cycle check and together create a cycle. The row lock makes them take turns. Under READ COMMITTED the second waits and re-reads; under REPEATABLE READ/SERIALIZABLE it fails with 40001 → `CATEGORY_CONCURRENT_MODIFICATION` 409. An advisory lock alone wouldn't refresh the second transaction's snapshot. |
| Triggers raise SQLSTATE 23514 with stable keys (`CATEGORY_HIERARCHY_CYCLE`, …) | The service maps them to API codes without parsing prose. |
| Migration validated existing data before installing triggers | Fails loudly instead of installing rules the data already breaks. |
| `npm run verify:db` | Read-only post-deploy check that the triggers, functions, lock row and data are all in place. |
