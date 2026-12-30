"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CollaborationPanel } from "@/components/CollaborationPanel";
import { AreaDrawer, OverviewMap } from "@/components/maps";
import { ReportList } from "@/components/ReportList";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, LinkButton, Loading, PageHeader, Select, Tabs, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useRequireUser } from "@/lib/auth";
import { formatDate, useAction, useApi } from "@/lib/hooks";
import {
  COORDINATOR_ROLES,
  MANAGER_ROLES,
  type Assignment,
  type Capability,
  type Category,
  type Collaboration,
  type Event,
  type Invitation,
  type LatLng,
  type OrganizationDetail,
  type Report,
  type ServiceArea,
} from "@/lib/types";

type Tab = "people" | "categories" | "areas" | "opportunities" | "work" | "collaborations" | "events" | "settings";

export default function OrganizationPage() {
  const { id } = useParams<{ id: string }>();
  const user = useRequireUser();
  const org = useApi<OrganizationDetail>(user ? `/organizations/${id}` : null);
  const [tab, setTab] = useState<Tab>("opportunities");

  if (!user || (org.loading && !org.data)) return <Loading />;
  if (org.error || !org.data) return <ErrorText>{org.error ?? "Organization not found"}</ErrorText>;

  const o = org.data;
  const isManager = MANAGER_ROLES.includes(o.myRole);
  const isCoordinator = COORDINATOR_ROLES.includes(o.myRole);

  return (
    <>
      <PageHeader title={o.name} subtitle={`${o.description ?? ""} You are ${o.myRole.toLowerCase()}.`} />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "opportunities", label: "Opportunities" },
          { id: "work", label: "Work board" },
          { id: "collaborations", label: "Collaborations" },
          { id: "people", label: "Members & teams" },
          { id: "categories", label: "Categories" },
          { id: "areas", label: "Service areas" },
          { id: "events", label: "Events" },
          ...(isManager ? [{ id: "settings" as const, label: "Settings" }] : []),
        ]}
      />
      {tab === "people" && <PeopleTab org={o} myUserId={user.id} isManager={isManager} onChanged={org.reload} />}
      {tab === "events" && <EventsTab orgId={o.id} isManager={isManager} />}
      {tab === "settings" && isManager && <SettingsTab org={o} onChanged={org.reload} />}
      {tab === "categories" && <CategoriesTab orgId={o.id} isManager={isManager} />}
      {tab === "areas" && <AreasTab orgId={o.id} isManager={isManager} />}
      {tab === "opportunities" && <OpportunitiesTab orgId={o.id} isCoordinator={isCoordinator} />}
      {tab === "work" && <WorkTab orgId={o.id} />}
      {tab === "collaborations" && <CollaborationsTab orgId={o.id} isCoordinator={isCoordinator} />}
    </>
  );
}

const ROLE_OPTIONS = ["OWNER", "ADMIN", "COORDINATOR", "MEMBER"] as const;

function PeopleTab({ org, myUserId, isManager, onChanged }: { org: OrganizationDetail; myUserId: string; isManager: boolean; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("MEMBER");
  const [teamName, setTeamName] = useState("");
  const [teamPick, setTeamPick] = useState<Record<string, string>>({});
  const [renaming, setRenaming] = useState<{ id: string; name: string; maxActive: string } | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
  const invitations = useApi<Invitation[]>(isManager ? `/organizations/${org.id}/invitations` : null);
  const isOwner = org.myRole === "OWNER";
  const act = (fn: () => Promise<unknown>) => run(async () => {
    await fn();
    await Promise.all([onChanged(), invitations.reload()]);
  });

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={`Members (${org.memberships.length})`}>
        <ul className="mb-3 divide-y divide-slate-100">
          {org.memberships.map((m) => {
            const isMe = m.user.id === myUserId;
            // Only owners change or remove owners; admins manage everyone else.
            const canManage = isManager && !isMe && (isOwner || m.role !== "OWNER");
            return (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium text-slate-900">{m.user.name}</span>
                  {isMe && <span className="ml-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">you</span>}
                  <span className="block truncate text-xs text-slate-500">{m.user.email}</span>
                </span>
                <span className="flex items-center gap-2">
                  {canManage ? (
                    <select
                      aria-label={`Role of ${m.user.name}`}
                      value={m.role}
                      disabled={busy}
                      onChange={(e) => void act(() => api("PATCH", `/organizations/${org.id}/members/${m.user.id}`, { role: e.target.value }))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      {ROLE_OPTIONS.filter((r) => isOwner || r !== "OWNER").map((r) => (
                        <option key={r} value={r}>
                          {r.toLowerCase()}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge status={m.role} />
                  )}
                  {canManage && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Remove ${m.user.name} from ${org.name}?`)) void act(() => api("DELETE", `/organizations/${org.id}/members/${m.user.id}`));
                      }}
                    >
                      Remove
                    </Button>
                  )}
                  {isMe && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (!confirm(`Leave ${org.name}?`)) return;
                        void run(async () => {
                          await api("DELETE", `/organizations/${org.id}/members/${myUserId}`);
                          router.push("/organizations");
                        });
                      }}
                    >
                      Leave
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {isManager && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void act(async () => {
                await api("POST", `/organizations/${org.id}/invitations`, { email, role });
                setInvited(email);
                setEmail("");
              });
            }}
          >
            <div className="min-w-48 flex-1">
              <Field label="Invite by email" hint="Works even if they don't have an account yet.">
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            </div>
            <div className="w-36">
              <Field label="Role">
                <Select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="MEMBER">Member</option>
                  <option value="COORDINATOR">Coordinator</option>
                  <option value="ADMIN">Admin</option>
                </Select>
              </Field>
            </div>
            <Button type="submit" disabled={busy}>
              Send invite
            </Button>
          </form>
        )}
        {invited && <p className="mt-2 text-sm text-emerald-800">Invitation sent to {invited}.</p>}
        {isManager && !!invitations.data?.length && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Waiting to accept</p>
            <ul className="divide-y divide-slate-100">
              {invitations.data.map((invitation) => (
                <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate text-slate-800">{invitation.email}</span>
                    <span className="block text-xs text-slate-500">
                      {invitation.role.toLowerCase()} · invited by {invitation.invitedBy.name} · expires {formatDate(invitation.expiresAt)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void act(() => api("DELETE", `/organizations/${org.id}/invitations/${invitation.id}`))}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      <Card title={`Teams (${org.teams.length})`}>
        {org.teams.length === 0 && <Empty icon="👥">No teams yet. Teams are what you assign to reports.</Empty>}
        <ul className="mb-3 space-y-3">
          {org.teams.map((t) => {
            const inTeam = new Set(t.memberships.map((tm) => tm.organizationMembership.id));
            const candidates = org.memberships.filter((m) => !inTeam.has(m.id));
            return (
              <li key={t.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {renaming?.id === t.id ? (
                    <form
                      className="flex flex-1 flex-wrap items-center gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const parsed = renaming.maxActive.trim() === "" ? null : Number(renaming.maxActive);
                        void act(async () => {
                          await api("PATCH", `/organizations/${org.id}/teams/${t.id}`, {
                            name: renaming.name,
                            maxActiveAssignments: parsed,
                          });
                          setRenaming(null);
                        });
                      }}
                    >
                      <div className="min-w-40 flex-1">
                        <Input
                          required
                          minLength={2}
                          value={renaming.name}
                          onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                          placeholder="Team name"
                        />
                      </div>
                      <div className="w-36">
                        <Field label="Active limit" hint="Blank means unlimited.">
                          <Input
                          type="number"
                          min={1}
                          max={1000}
                          value={renaming.maxActive}
                          onChange={(e) => setRenaming({ ...renaming, maxActive: e.target.value })}
                          placeholder="Max active"
                          aria-label="Max active assignments"
                          />
                        </Field>
                      </div>
                      <Button type="submit" variant="secondary" disabled={busy}>
                        Save
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <div>
                      <p className="font-medium text-slate-900">{t.name}</p>
                      <p className="text-xs text-slate-500">
                        {t.maxActiveAssignments != null ? `Max ${t.maxActiveAssignments} active` : "Unlimited active assignments"}
                      </p>
                    </div>
                  )}
                  {isManager && renaming?.id !== t.id && (
                    <span className="flex gap-1">
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setRenaming({
                            id: t.id,
                            name: t.name,
                            maxActive: t.maxActiveAssignments != null ? String(t.maxActiveAssignments) : "",
                          })
                        }
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (confirm(`Deactivate team ${t.name}? It will no longer be offered for new work.`)) {
                            void act(() => api("PATCH", `/organizations/${org.id}/teams/${t.id}`, { isActive: false }));
                          }
                        }}
                      >
                        Deactivate
                      </Button>
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.memberships.length === 0 && <span className="text-xs text-slate-500">No members yet</span>}
                  {t.memberships.map((tm) => (
                    <span key={tm.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1 text-xs text-slate-700">
                      {tm.organizationMembership.user.name}
                      {isManager && (
                        <button
                          type="button"
                          aria-label={`Remove ${tm.organizationMembership.user.name} from ${t.name}`}
                          onClick={() => void act(() => api("DELETE", `/organizations/${org.id}/teams/${t.id}/members/${tm.organizationMembership.id}`))}
                          className="flex h-4 w-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-300 hover:text-slate-800"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {isManager && candidates.length > 0 && (
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void act(() => api("POST", `/organizations/${org.id}/teams/${t.id}/members`, { membershipId: teamPick[t.id] }));
                    }}
                  >
                    <Select required value={teamPick[t.id] ?? ""} onChange={(e) => setTeamPick({ ...teamPick, [t.id]: e.target.value })}>
                      <option value="">Add a member…</option>
                      {candidates.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.user.name}
                        </option>
                      ))}
                    </Select>
                    <Button type="submit" variant="secondary" disabled={busy}>
                      Add
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        {isManager && (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void act(async () => {
                await api("POST", `/organizations/${org.id}/teams`, { name: teamName });
                setTeamName("");
              });
            }}
          >
            <div className="flex-1">
              <Field label="New team">
                <Input required minLength={2} value={teamName} onChange={(e) => setTeamName(e.target.value)} />
              </Field>
            </div>
            <Button type="submit" disabled={busy}>
              Create
            </Button>
          </form>
        )}
      </Card>
      <div className="md:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}

function SettingsTab({ org, onChanged }: { org: OrganizationDetail; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(org.name);
  const [description, setDescription] = useState(org.description ?? "");
  const [saved, setSaved] = useState(false);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Profile">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setSaved(false);
            void run(async () => {
              await api("PATCH", `/organizations/${org.id}`, { name, description: description || null });
              await onChanged();
              setSaved(true);
            });
          }}
        >
          <Field label="Name">
            <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Description">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy}>
              Save
            </Button>
            {saved && <span className="text-sm text-emerald-700">Saved</span>}
          </div>
        </form>
      </Card>
      {org.myRole === "OWNER" && (
        <Card title="Deactivate organization">
          <p className="text-sm text-slate-600">
            Deactivating hides the organization from listings and stops new reports from being offered to it. Its history is kept and an owner can
            reactivate it.
          </p>
          <Button
            variant="danger"
            className="mt-3"
            disabled={busy}
            onClick={() => {
              if (!confirm(`Deactivate ${org.name}?`)) return;
              void run(async () => {
                await api("POST", `/organizations/${org.id}/deactivate`);
                router.push("/organizations");
              });
            }}
          >
            Deactivate
          </Button>
        </Card>
      )}
      <div className="md:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}

function EventsTab({ orgId, isManager }: { orgId: string; isManager: boolean }) {
  const events = useApi<Event[]>(`/events?organizationId=${orgId}`);
  return (
    <Card title="Events hosted by this organization" actions={isManager && <LinkButton href="/events">New event</LinkButton>}>
      {!events.data ? (
        <Loading />
      ) : events.data.length === 0 ? (
        <Empty icon="📅">No events yet.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {events.data.map((ev) => (
            <li key={ev.id}>
              <Link href={`/events/${ev.id}`} className="flex items-center justify-between gap-3 px-1 py-2.5 hover:bg-slate-50">
                <span>
                  <span className="block text-sm font-medium text-slate-900">{ev.title}</span>
                  <span className="text-xs text-slate-500">{formatDate(ev.startsAt)}</span>
                </span>
                <Badge status={ev.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CategoriesTab({ orgId, isManager }: { orgId: string; isManager: boolean }) {
  const categories = useApi<Category[]>("/categories");
  const capabilities = useApi<Capability[]>(`/organizations/${orgId}/categories`);
  const { busy, error, run } = useAction();

  if (!categories.data || !capabilities.data) return <Loading />;
  const selected = new Set(capabilities.data.map((c) => c.categoryId));
  const byParent = new Map<string | null, Category[]>();
  for (const c of categories.data) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);

  const toggle = (categoryId: string) =>
    void run(async () => {
      await api(selected.has(categoryId) ? "DELETE" : "PUT", `/organizations/${orgId}/categories/${categoryId}`);
      await capabilities.reload();
    });

  const renderTree = (parentId: string | null, depth: number): React.ReactNode =>
    (byParent.get(parentId) ?? []).map((c) => (
      <div key={c.id}>
        <label className="flex items-center gap-2 py-1 text-sm" style={{ paddingLeft: depth * 20 }}>
          <input type="checkbox" checked={selected.has(c.id)} disabled={!isManager || busy} onChange={() => toggle(c.id)} />
          {c.name}
        </label>
        {renderTree(c.id, depth + 1)}
      </div>
    ));

  return (
    <Card title="Categories you handle">
      <p className="mb-3 text-sm text-slate-600">
        Ticking a category also covers everything beneath it: handling “Environment” means you are offered “Waste” reports too.
      </p>
      {categories.data.length === 0 ? <Empty>No categories exist yet. A platform admin creates them.</Empty> : renderTree(null, 0)}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function AreasTab({ orgId, isManager }: { orgId: string; isManager: boolean }) {
  const areas = useApi<ServiceArea[]>(`/organizations/${orgId}/service-areas`);
  const { busy, error, run } = useAction();
  const [points, setPoints] = useState<LatLng[]>([]);
  const [name, setName] = useState("");

  if (!areas.data) return <Loading />;
  const existing = areas.data.map((a) => ({ id: a.id, name: a.name, coordinates: a.area.coordinates }));

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Map" className="lg:col-span-2">
        {isManager ? (
          <>
            <p className="mb-2 text-sm text-slate-600">Click the map to outline a new area (at least 3 points). Blue shapes are your current areas.</p>
            <AreaDrawer points={points} onAddPoint={(p) => setPoints([...points, p])} existing={existing} />
          </>
        ) : (
          <OverviewMap areas={existing} />
        )}
      </Card>
      <div className="space-y-4">
        {isManager && (
          <Card title="New area">
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const ring = [...points, points[0]!].map((p) => [p.lng, p.lat]);
                void run(async () => {
                  await api("POST", `/organizations/${orgId}/service-areas`, { name, area: { type: "Polygon", coordinates: [ring] } });
                  setPoints([]);
                  setName("");
                  await areas.reload();
                });
              }}
            >
              <Field label="Name">
                <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="North Pune" />
              </Field>
              <p className="text-xs text-slate-500">{points.length} point{points.length === 1 ? "" : "s"} placed</p>
              <div className="flex gap-2">
                <Button type="submit" disabled={busy || points.length < 3}>
                  Save area
                </Button>
                <Button type="button" variant="ghost" onClick={() => setPoints(points.slice(0, -1))} disabled={points.length === 0}>
                  Undo
                </Button>
                <Button type="button" variant="ghost" onClick={() => setPoints([])} disabled={points.length === 0}>
                  Clear
                </Button>
              </div>
              <ErrorText>{error}</ErrorText>
            </form>
          </Card>
        )}
        <Card title="Current areas">
          {areas.data.length === 0 ? (
            <Empty>No service areas yet. You only receive independent reports inside your areas.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {areas.data.map((a) => (
                <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                  {a.name}
                  {isManager && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api("DELETE", `/organizations/${orgId}/service-areas/${a.id}`);
                          await areas.reload();
                        })
                      }
                    >
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function OpportunitiesTab({ orgId, isCoordinator }: { orgId: string; isCoordinator: boolean }) {
  const reports = useApi<Report[]>(`/reports/opportunities?organizationId=${orgId}`);
  const { busy, error, run } = useAction();
  const [declined, setDeclined] = useState(false);
  if (!reports.data) return reports.error ? <ErrorText>{reports.error}</ErrorText> : <Loading />;
  return (
    <Card title="Reports offered to you">
      <p className="mb-3 text-sm text-slate-600">
        Verified reports in your service areas and categories that no team is working on.{" "}
        {isCoordinator ? "Open one to claim it for a team, or decline to dismiss it." : "Coordinators can claim them."}
      </p>
      {reports.data.length > 0 && (
        <div className="mb-3">
          <OverviewMap height={300} points={reports.data.map((r) => ({ id: r.id, label: r.title, location: r.location }))} />
        </div>
      )}
      {reports.data.length === 0 ? (
        <ReportList reports={[]} empty="Nothing to claim right now." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {reports.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <Link href={`/reports/${r.id}`} className="truncate font-medium text-emerald-800 hover:underline">
                  {r.title}
                </Link>
                <p className="text-xs text-slate-500">
                  <Badge status={r.status} /> · reported {formatDate(r.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isCoordinator && <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api("POST", `/reports/opportunities/${r.id}/${orgId}/decline`);
                      setDeclined(true);
                      await reports.reload();
                    })
                  }
                >
                  Decline
                </Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2">
        <ErrorText>{error}</ErrorText>
        {declined && !error && <p role="status" className="text-sm text-emerald-700">Opportunity declined.</p>}
      </div>
    </Card>
  );
}

function WorkTab({ orgId }: { orgId: string }) {
  const assignments = useApi<Assignment[]>(`/organizations/${orgId}/assignments`);
  if (!assignments.data) return <Loading />;
  return (
    <Card title="Assignments">
      {assignments.data.length === 0 ? (
        <Empty>Your teams have not claimed any reports yet.</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {assignments.data.map((a) => (
            <li key={a.id}>
              <Link href={`/reports/${a.reportId}`} className="flex items-center justify-between gap-3 px-1 py-2.5 hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{a.report?.title}</p>
                  <p className="text-xs text-slate-500">
                    {a.team?.name} · claimed {formatDate(a.createdAt)}
                    {a.status === "CLAIMED" && ` · start by ${formatDate(a.startDeadlineAt)}`}
                  </p>
                </div>
                <Badge status={a.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CollaborationsTab({ orgId, isCoordinator }: { orgId: string; isCoordinator: boolean }) {
  const items = useApi<Collaboration[]>(`/collaborations?organizationId=${orgId}`);
  if (!items.data) return <Loading />;
  const received = items.data.filter((c) => c.organizationId === orgId);
  const sent = items.data.filter((c) => c.organizationId !== orgId);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Invitations received</h2>
        {received.length === 0 && <Card><Empty>No invitations.</Empty></Card>}
        {received.map((c) => (
          <div key={c.id}>
            <p className="mb-1 text-sm">
              <Link href={`/reports/${c.assignment?.report.id}`} className="font-medium text-emerald-800 hover:underline">
                {c.assignment?.report.title}
              </Link>{" "}
              <span className="text-slate-500">from {c.assignment?.organization.name}</span>
            </p>
            {isCoordinator ? (
              <CollaborationPanel collaboration={c} onChanged={items.reload} />
            ) : (
              <Badge status={c.status} />
            )}
          </div>
        ))}
      </div>
      <Card title="Invitations sent">
        {sent.length === 0 ? (
          <Empty>None.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sent.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {c.organization.name} · <Link href={`/reports/${c.assignment?.report.id}`} className="text-emerald-800 hover:underline">{c.assignment?.report.title}</Link>
                </span>
                <Badge status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
