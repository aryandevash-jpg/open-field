# Deferred (non-MVP) tasks

Items from the design / `backend/docs/implementation-decisions.md` that are
deliberately not part of the MVP. They are "upgrade later" and each needs a
product-owner decision before work starts (the doc says upgrades are only done
after asking).

## Still deferred

- Text similarity (trigram) and parent-category matching for duplicate
  suggestions (duplicates are currently "same category within 150 m").
- Event boundaries (polygon / multipolygon) instead of a single meeting point.
- Editing a service area in place (currently remove + add only).
- `ReportOpportunity` decline / viewed tracking — done: opportunities now have
  an `OPEN | VIEWED | DECLINED` status, listing marks them `VIEWED`, and
  `POST /reports/opportunities/:reportId/:organizationId/decline` marks one
  `DECLINED`.
- Team capacity (`maxActiveAssignments`) — done: set on a team; a claim or
  transfer into a full team fails with `TEAM_CAPACITY_EXCEEDED`.
- Collaborator work permissions (start/complete on an assignment) — done:
  members of organizations with an ACCEPTED collaboration on the assignment
  may now start and complete it.
- Email to organizations about new reports in their area — done: managers of
  matched organizations (verified, with emails on) get an email after the
  report is verified and offered.
- Per-field diff in edit history — done: `ReportHistory.details` holds
  `{ "<field>": { from, to } }` for `EDITED` rows.

## Still deferred (unchanged)

- `report_subscriptions` fan-out channels beyond the current in-app
  notifications and the report-update emails.
- Organization ownership transfer flow.
- Digest instead of one email per report update.
- Real email provider / HTML email templates — Resend REST API integration added (`RESEND_API_KEY`, fallback to `SMTP_URL` / console). HTML templates remain optional.

## Frontend

- Public, indexable neighbourhood / city page — done: `/nearby` reuses the
  landing page's live "near you" explorer.
- Dedicated map page with clustering and filters — done (as `/map`: the
  report list as status-coloured map markers with a status filter;
  clustering is still not implemented).
- Toast UI for pushed notifications — done: new notifications appear as
  auto-dismissing toasts (see `src/components/Toasts.tsx`).
- Transfer to teams of other organizations from the UI (the API supports it;
  the UI lists only the user's own teams).
- Mark-duplicate by picking from nearby suggestions instead of pasting a
  report id.

## Product decisions (ask first)

- Requiring a verified email before reports — done: signed-in users receive 403 `EMAIL_NOT_VERIFIED` until verified; guest reports require confirming the emailed link before publishing.
- Guest reporting — done: independent reports with direct object-storage uploads (`uploads/guest/`) and email verification before publishing.
- Geography caveats: great-circle edges and planar `ST_IsValid` for large
  country-scale shapes.

## Production-readiness (excluded from MVP by design)

Rate limits (login / forgot-password / resend, `/feed/public`), typed
response schemas, hiding `/api/docs` in production, typed client
generation, account deletion / data export, two-factor sign-in, IP/location
in the session list.
