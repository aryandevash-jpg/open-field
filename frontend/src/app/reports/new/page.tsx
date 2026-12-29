"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PointPicker } from "@/components/maps";
import { NearbyReportList, useNearbyReports } from "@/components/NearbyReports";
import { PhotoUploader, type MediaInput } from "@/components/PhotoUploader";
import { Button, Card, ErrorText, Field, Input, Loading, PageHeader, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useRequireUser } from "@/lib/auth";
import { useAction, useApi } from "@/lib/hooks";
import type { Category, Event, LatLng, Report } from "@/lib/types";

function NewReportForm() {
  const user = useRequireUser();
  const router = useRouter();
  const params = useSearchParams();
  const categories = useApi<Category[]>(user ? "/categories" : null);
  const events = useApi<Event[]>(user ? "/events" : null);
  const { busy, error, run, setError } = useAction();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [eventId, setEventId] = useState(params.get("eventId") ?? "");
  const [location, setLocation] = useState<LatLng | null>(null);
  const [media, setMedia] = useState<MediaInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const nearby = useNearbyReports(location, categoryId);

  if (!user) return <Loading />;

  if (!user.emailVerifiedAt) {
    return (
      <>
        <PageHeader title="Report an issue" subtitle="Confirm your email address to submit reports." />
        <Card title="Email verification required">
          <p className="text-sm text-slate-700">
            We require a verified email address before submitting reports. Check your inbox at{" "}
            <span className="font-medium">{user.email}</span> for your confirmation link.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api("POST", "/auth/me/verification-email");
                  setVerificationSent(true);
                })
              }
            >
              {busy ? "Sending…" : "Resend verification email"}
            </Button>
            {verificationSent && <span className="text-sm text-emerald-700">Verification email sent. Check your inbox.</span>}
          </div>
          <div className="mt-3">
            <ErrorText>{error}</ErrorText>
          </div>
        </Card>
      </>
    );
  }

  const useMyLocation = () =>
    navigator.geolocation.getCurrentPosition(
      (position) => setLocation({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => setError("Could not read your location. Click the map instead.")
    );

  // Show sub-categories under their parent ("Environment › Waste").
  const byId = new Map(categories.data?.map((c) => [c.id, c]) ?? []);
  const label = (category: Category): string => {
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    return parent ? `${label(parent)} › ${category.name}` : category.name;
  };
  const options = (categories.data ?? []).map((c) => ({ id: c.id, label: label(c) })).sort((a, b) => a.label.localeCompare(b.label));

  return (
    <>
      <PageHeader title="Report an issue" subtitle="Describe what you saw and mark where it is. A verifier will review it." />
      <form
        className="grid gap-4 lg:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!location) {
            setError("Click the map to mark where the issue is.");
            return;
          }
          void run(async () => {
            const report = await api<Report>("POST", "/reports", {
              title,
              description,
              categoryId,
              location,
              eventId: eventId || undefined,
              media,
            });
            router.push(`/reports/${report.id}`);
          });
        }}
      >
        <Card>
          <div className="space-y-3">
            <Field label="Title">
              <Input required minLength={3} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Overflowing garbage bin" />
            </Field>
            <Field label="Category">
              <Select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Choose a category…</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Description">
              <Textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is the problem, and since when?" />
            </Field>
            <Field label="Event (optional)" hint="Link the report to a campaign you are part of.">
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <option value="">Not part of an event</option>
                {events.data?.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} — {ev.hostOrganization?.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Photos (optional)" hint="JPEG, PNG or WebP, up to 10 MB each.">
              <PhotoUploader onChange={(next, pending) => { setMedia(next); setUploading(pending); }} />
            </Field>
          </div>
        </Card>
        <Card title="Location" actions={<Button type="button" variant="secondary" onClick={useMyLocation}>Use my location</Button>}>
          <PointPicker
            value={location}
            onChange={setLocation}
            others={(nearby.data ?? []).map((n) => ({ id: n.id, label: `${n.title} (${n.distanceMeters} m)`, location: n.location }))}
          />
          <p className="mt-2 text-xs text-slate-500">
            {location ? `Selected ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : "Click the map to place the issue."}
          </p>
        </Card>
        {nearby.data && nearby.data.length > 0 && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 lg:col-span-2">
            <p className="text-sm font-medium text-amber-900">Already reported? Similar open reports within 150 m:</p>
            <p className="mb-1 text-xs text-amber-800">If one of these is the same issue, there is no need to report it again.</p>
            <NearbyReportList reports={nearby.data} />
          </div>
        )}
        <div className="space-y-3 lg:col-span-2">
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy || uploading}>
            {busy ? "Submitting…" : uploading ? "Waiting for uploads…" : "Submit report"}
          </Button>
        </div>
      </form>
    </>
  );
}

export default function NewReportPage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewReportForm />
    </Suspense>
  );
}
