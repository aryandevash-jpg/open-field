"use client";

import { PointPicker } from "@/components/maps";
import { Field, Input } from "@/components/ui";
import type { LatLng } from "@/lib/types";

export type MeetingPoint = { location: LatLng | null; name: string };

// Optional meeting point for an event: click the map to drop the pin, then
// name the place. Used when creating an event and when editing one.
export function MeetingPointField({ value, onChange }: { value: MeetingPoint; onChange: (value: MeetingPoint) => void }) {
  return (
    <div className="space-y-2">
      <div className="text-sm">
        <span className="mb-1 block font-medium text-slate-700">Meeting point (optional)</span>
        <PointPicker height={220} value={value.location} onChange={(location) => onChange({ ...value, location })} />
        <span className="mt-1 block text-xs text-slate-500">Click the map where people should gather.</span>
      </div>
      {value.location && (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Place name">
              <Input value={value.name} maxLength={200} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="Gate 2, Lakeside Park" />
            </Field>
          </div>
          <button type="button" className="mb-1 text-sm text-slate-500 hover:text-red-700" onClick={() => onChange({ location: null, name: "" })}>
            Remove pin
          </button>
        </div>
      )}
    </div>
  );
}

export const directionsUrl = (location: LatLng) =>
  `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`;
