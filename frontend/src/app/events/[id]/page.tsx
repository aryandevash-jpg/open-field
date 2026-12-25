"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { OverviewMap } from "@/components/maps";
import { directionsUrl, MeetingPointField, type MeetingPoint } from "@/components/MeetingPointField";
import { ReportList } from "@/components/ReportList";
import { Badge, Button, Card, Empty, ErrorText, Field, LinkButton, Loading, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useRequireUser } from "@/lib/auth";
import { formatDate, useAction, useApi } from "@/lib/hooks";
import { MANAGER_ROLES, type Event, type MyOrganization, type Participation, type Report } from "@/lib/types";

export default function EventPage() {
  const { id } = useParams<{ id: string }>();
  const user = useRequireUser();
  const event = useApi<Event>(user ? `/events/${id}` : null);
  const myOrgs = useApi<MyOrganization[]>(user ? "/organizations" : null);
  const { busy, error, run } = useAction();
  const [requestOrg, setRequestOrg] = useState("");
  const [editingPlace, setEditingPlace] = useState<MeetingPoint | null>(null);

  const hostMembership = myOrgs.data?.find((m) => m.organization.id === event.data?.hostOrganizationId);
  const isHostManager = !!hostMembership && MANAGER_ROLES.includes(hostMembership.role);
  const participations = useApi<Participation[]>(hostMembership ? `/events/${id}/participations` : null);
  // Where the user's own organizations stand (pending, approved, left…).
  const mine = useApi<Participation[]>(user ? `/events/${id}/my-participations` : null);
  // Visible to host members and approved participants; others get 403, shown as a hint.
  const reports = useApi<Report[]>(user ? `/events/${id}/reports` : null);

  if (!user || (event.loading && !event.data)) return <Loading />;
  if (event.error || !event.data) return <ErrorText>{event.error ?? "Event not found"}</ErrorText>;
  const e = event.data;
  const isActiveParticipant = (organizationId: string) =>
    mine.data?.some((p) => p.organizationId === organizationId && (p.status === "PENDING" || p.status === "APPROVED"));
  const managesOrg = (organizationId: string) =>
    (myOrgs.data ?? []).some((m) => m.organization.id === organizationId && MANAGER_ROLES.includes(m.role));
  const requestable = (myOrgs.data ?? []).filter(
    (m) => MANAGER_ROLES.includes(m.role) && m.organization.id !== e.hostOrganizationId && !isActiveParticipant(m.organization.id)
  );
  const placeEditable = isHostManager && (e.status === "DRAFT" || e.status === "ACTIVE");

  const act = (path: string, body?: unknown) =>
    run(async () => {
      await api("POST", path, body);
      await Promise.all([event.reload(), participations.reload(), mine.reload(), reports.reload()]);
    });

  const savePlace = (place: MeetingPoint) =>
    run(async () => {
      await api("PATCH", `/events/${e.id}`, {
        location: place.location,
        ...(place.location ? { locationName: place.name.trim() || null } : {}),
      });
      setEditingPlace(null);
      await event.reload();
    });

  return (
    <>
      <PageHeader
        title={e.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge status={e.status} /> Hosted by {e.hostOrganization?.name} · {formatDate(e.startsAt)}
            {e.endsAt && ` – ${formatDate(e.endsAt)}`}
          </span>
        }
        actions={e.status === "ACTIVE" && <LinkButton href={`/reports/new?eventId=${e.id}`}>Report for this event</LinkButton>}
      />
      {e.description && <p className="mb-4 text-sm text-slate-700">{e.description}</p>}
      {e.status === "DRAFT" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span>This event is a draft: only members of {e.hostOrganization?.name} can see it, and it does not accept reports or requests yet.</span>
          {isHostManager && (
            <Button disabled={busy} onClick={() => void act(`/events/${e.id}/publish`)}>
              Publish event
            </Button>
          )}
        </div>
      )}
      {e.status === "CANCELLED" && (
        <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-100 p-4 text-sm text-slate-700">This event was cancelled. Reports already submitted keep their own progress.</div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Event reports" className="lg:col-span-2">
          {reports.error ? (
            <Empty>Only the host and approved participating organizations can see this event&apos;s reports.</Empty>
          ) : !reports.data ? (
            <Loading />
          ) : (
            <>
              {reports.data.length > 0 && (
                <div className="mb-3">
                  <OverviewMap height={280} points={reports.data.map((r) => ({ id: r.id, label: r.title, location: r.location }))} />
                </div>
              )}
              <ReportList reports={reports.data} empty="No reports linked to this event yet." />
            </>
          )}
        </Card>

        <div className="space-y-4">
          {(e.location || placeEditable) && (
            <Card
              title="Meeting point"
              actions={
                placeEditable &&
                !editingPlace && (
                  <Button variant="ghost" onClick={() => setEditingPlace({ location: e.location, name: e.locationName ?? "" })}>
                    {e.location ? "Edit" : "Add"}
                  </Button>
                )
              }
            >
              {editingPlace ? (
                <form
                  className="space-y-3"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    void savePlace(editingPlace);
                  }}
                >
                  <MeetingPointField value={editingPlace} onChange={setEditingPlace} />
                  <div className="flex gap-2">
                    <Button type="submit" disabled={busy}>
                      Save
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setEditingPlace(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : e.location ? (
                <div className="space-y-2">
                  <OverviewMap height={200} points={[{ id: e.id, label: e.locationName ?? e.title, location: e.location, color: "#047857" }]} />
                  {e.locationName && <p className="text-sm font-medium text-slate-800">📍 {e.locationName}</p>}
                  <a href={directionsUrl(e.location)} target="_blank" rel="noreferrer" className="text-sm font-medium text-emerald-800 hover:underline">
                    Get directions ↗
                  </a>
                </div>
              ) : (
                <Empty>No meeting point yet. Add one so volunteers know where to go.</Empty>
              )}
            </Card>
          )}

          {!!mine.data?.length && (
            <Card title="Your organizations">
              <ul className="divide-y divide-slate-100">
                {mine.data.map((p) => (
                  <li key={p.organizationId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>{p.organization?.name}</span>
                    <span className="flex items-center gap-1">
                      <Badge status={p.status} />
                      {(p.status === "PENDING" || p.status === "APPROVED") && managesOrg(p.organizationId) && (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => {
                            const what = p.status === "PENDING" ? "Withdraw the request" : "Leave the event";
                            if (confirm(`${what} for ${p.organization?.name ?? "this organization"}? You lose access to the event's reports.`)) {
                              void act(`/events/${e.id}/participations/${p.organizationId}/withdraw`);
                            }
                          }}
                        >
                          {p.status === "PENDING" ? "Withdraw" : "Leave event"}
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {requestable.length > 0 && e.status === "ACTIVE" && (
            <Card title="Join this event">
              <form
                className="space-y-2"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  void act(`/events/${e.id}/participation-requests`, { organizationId: requestOrg });
                }}
              >
                <Field label="As organization">
                  <Select required value={requestOrg} onChange={(ev) => setRequestOrg(ev.target.value)}>
                    <option value="">Choose…</option>
                    {requestable.map((m) => (
                      <option key={m.organization.id} value={m.organization.id}>
                        {m.organization.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button type="submit" disabled={busy}>
                  Ask to participate
                </Button>
              </form>
            </Card>
          )}

          {hostMembership && (
            <Card title="Participating organizations">
              {!participations.data?.length ? (
                <Empty>No requests yet.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {participations.data.map((p) => (
                    <li key={p.organizationId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>{p.organization?.name}</span>
                      {p.status === "PENDING" && isHostManager ? (
                        <span className="flex gap-1">
                          <Button disabled={busy} onClick={() => void act(`/events/${e.id}/participations/${p.organizationId}/approve`)}>
                            Approve
                          </Button>
                          <Button variant="secondary" disabled={busy} onClick={() => void act(`/events/${e.id}/participations/${p.organizationId}/reject`)}>
                            Reject
                          </Button>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Badge status={p.status} />
                          {p.status === "APPROVED" && isHostManager && (
                            <Button
                              variant="ghost"
                              disabled={busy}
                              onClick={() => {
                                if (confirm(`Remove ${p.organization?.name ?? "this organization"} from the event? They lose access to its reports.`)) {
                                  void act(`/events/${e.id}/participations/${p.organizationId}/remove`);
                                }
                              }}
                            >
                              Remove
                            </Button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {isHostManager && (e.status === "ACTIVE" || e.status === "DRAFT") && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {e.status === "ACTIVE" && (
                    <Button variant="secondary" disabled={busy} onClick={() => void act(`/events/${e.id}/complete`)}>
                      Mark event completed
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Cancel this event? Participating organizations will be told.")) void act(`/events/${e.id}/cancel`);
                    }}
                  >
                    Cancel event
                  </Button>
                </div>
              )}
            </Card>
          )}
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
    </>
  );
}
