"use client";

import Link from "next/link";
import { useState } from "react";
import { PointPicker } from "@/components/maps";
import { PhotoUploader, type MediaInput } from "@/components/PhotoUploader";
import { Button, Card, ErrorText, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/hooks";
import type { Category, LatLng } from "@/lib/types";

export default function GuestReportPage() {
  const categories = useApi<Category[]>("/categories/public");
  const { busy, error, run, setError } = useAction();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState<LatLng | null>(null);
  const [media, setMedia] = useState<MediaInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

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
  const options = (categories.data ?? [])
    .map((c) => ({ id: c.id, label: label(c) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  if (submittedEmail) {
    return (
      <>
        <PageHeader title="Confirm your email" subtitle="One last step before your report is published." />
        <Card title="Check your inbox">
          <p className="text-sm text-slate-700">
            We sent a confirmation link to <span className="font-medium">{submittedEmail}</span>. Open it within 24 hours to
            publish your report for verification.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Nothing is shown to verifiers or organizations until you confirm your email address.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/" className="text-sm font-medium text-emerald-700 hover:underline">
              Back to home
            </Link>
            <Link href="/login" className="text-sm font-medium text-slate-600 hover:underline">
              Sign in or create an account
            </Link>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Report an issue as a guest"
        subtitle="No account needed. We will email you a link to confirm before publishing your report."
        actions={
          <Link href="/login" className="text-sm font-medium text-emerald-700 hover:underline">
            Have an account? Sign in
          </Link>
        }
      />
      <form
        className="grid gap-4 lg:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!location) {
            setError("Click the map to mark where the issue is.");
            return;
          }
          void run(async () => {
            await api("POST", "/reports/guest", {
              title,
              description,
              categoryId,
              location,
              email,
              name: name.trim() || undefined,
              media,
            });
            setSubmittedEmail(email);
          });
        }}
      >
        <Card>
          <div className="space-y-3">
            <Field label="Title">
              <Input
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Overflowing garbage bin"
              />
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
              <Textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is the problem, and since when?"
              />
            </Field>
            <Field label="Your email" hint="We will send a confirmation link and status updates to this address.">
              <Input
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Your name (optional)">
              <Input
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="How you'd like to be listed"
              />
            </Field>
            <Field label="Photos (optional)" hint="JPEG, PNG or WebP, up to 10 MB each.">
              <PhotoUploader
                uploadEndpoint="/uploads/guest"
                onChange={(next, pending) => {
                  setMedia(next);
                  setUploading(pending);
                }}
              />
            </Field>
          </div>
        </Card>
        <Card
          title="Location"
          actions={
            <Button type="button" variant="secondary" onClick={useMyLocation}>
              Use my location
            </Button>
          }
        >
          <PointPicker value={location} onChange={setLocation} />
          <p className="mt-2 text-xs text-slate-500">
            {location ? `Selected ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : "Click the map to place the issue."}
          </p>
        </Card>
        <div className="space-y-3 lg:col-span-2">
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy || uploading}>
            {busy ? "Sending confirmation…" : uploading ? "Waiting for uploads…" : "Send confirmation link"}
          </Button>
        </div>
      </form>
    </>
  );
}
