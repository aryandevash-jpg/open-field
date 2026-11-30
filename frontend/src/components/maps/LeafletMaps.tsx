"use client";

// Leaflet touches `window`, so this module is only loaded in the browser via
// the dynamic() wrappers in ./index.tsx. Circle markers avoid Leaflet's
// default marker image assets.

import { Circle, CircleMarker, MapContainer, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { useEffect } from "react";
import type { LatLng } from "@/lib/types";

export const DEFAULT_CENTER: LatLng = { lat: 18.5204, lng: 73.8567 }; // Pune

const Tiles = () => (
  <TileLayer
    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
  />
);

function ClickHandler({ onClick }: { onClick: (point: LatLng) => void }) {
  useMapEvents({ click: (event) => onClick({ lat: event.latlng.lat, lng: event.latlng.lng }) });
  return null;
}

function Recenter({ center }: { center: LatLng }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng]);
  }, [center.lat, center.lng, map]);
  return null;
}

// GeoJSON rings are [lng, lat]; Leaflet wants [lat, lng].
const toLeaflet = (ring: number[][]) => ring.map(([lng, lat]) => [lat!, lng!] as [number, number]);

export type MapArea = { id: string; name: string; coordinates: number[][][][] };
export type MapPoint = { id: string; label: string; location: LatLng; color?: string; onClick?: () => void };

// `others` are shown for context (e.g. nearby reports) and are not selectable.
export function PointPicker({
  value,
  onChange,
  others = [],
  height = 320,
}: {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  others?: MapPoint[];
  height?: number;
}) {
  const center = value ?? DEFAULT_CENTER;
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height }} className="rounded-xl border border-slate-200">
      <Tiles />
      <ClickHandler onClick={onChange} />
      {others.map((point) => (
        <CircleMarker key={point.id} center={[point.location.lat, point.location.lng]} radius={6} pathOptions={{ color: point.color ?? "#b45309", fillOpacity: 0.6 }}>
          <Tooltip>{point.label}</Tooltip>
        </CircleMarker>
      ))}
      {value && (
        <>
          <Recenter center={value} />
          <CircleMarker center={[value.lat, value.lng]} radius={9} pathOptions={{ color: "#047857", fillOpacity: 0.7 }} />
        </>
      )}
    </MapContainer>
  );
}

export function AreaDrawer({
  points,
  onAddPoint,
  existing = [],
  height = 380,
}: {
  points: LatLng[];
  onAddPoint: (point: LatLng) => void;
  existing?: MapArea[];
  height?: number;
}) {
  // Centre on the first existing area's outer ring (average of its corners).
  const ring = existing[0]?.coordinates[0]?.[0];
  const ringCenter = ring?.length
    ? { lat: ring.reduce((sum, p) => sum + p[1]!, 0) / ring.length, lng: ring.reduce((sum, p) => sum + p[0]!, 0) / ring.length }
    : null;
  const center = points[0] ?? ringCenter ?? DEFAULT_CENTER;
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={12} style={{ height }} className="rounded-xl border border-slate-200">
      <Tiles />
      <ClickHandler onClick={onAddPoint} />
      {existing.map((area) =>
        area.coordinates.map((polygon, index) => (
          <Polygon key={`${area.id}-${index}`} positions={polygon.map(toLeaflet)} pathOptions={{ color: "#0369a1", weight: 2, fillOpacity: 0.15 }}>
            <Tooltip>{area.name}</Tooltip>
          </Polygon>
        ))
      )}
      {points.length >= 3 ? (
        <Polygon positions={points.map((p) => [p.lat, p.lng])} pathOptions={{ color: "#047857", dashArray: "4", fillOpacity: 0.25 }} />
      ) : (
        points.length > 1 && <Polyline positions={points.map((p) => [p.lat, p.lng])} pathOptions={{ color: "#047857" }} />
      )}
      {points.map((p, index) => (
        <CircleMarker key={index} center={[p.lat, p.lng]} radius={5} pathOptions={{ color: "#047857", fillOpacity: 1 }} />
      ))}
    </MapContainer>
  );
}

// Zoom that fits a circle of `meters` in a typical card.
const zoomFor = (meters: number) => (meters <= 1000 ? 14 : meters <= 2500 ? 13 : meters <= 5000 ? 12 : meters <= 10_000 ? 11 : 10);

function FitArea({ center, radiusMeters }: { center: LatLng; radiusMeters: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], zoomFor(radiusMeters));
  }, [center.lat, center.lng, radiusMeters, map]);
  return null;
}

// With `area`, the map centres on it, draws the search radius and a
// "you are here" dot; otherwise it centres on the first point.
export function OverviewMap({
  points = [],
  areas = [],
  area,
  height = 360,
}: {
  points?: MapPoint[];
  areas?: MapArea[];
  area?: { center: LatLng; radiusMeters: number };
  height?: number;
}) {
  const first = area?.center ?? points[0]?.location ?? DEFAULT_CENTER;
  return (
    // No wheel zoom: these maps sit inside scrolling pages (use the +/- buttons).
    <MapContainer center={[first.lat, first.lng]} zoom={area ? zoomFor(area.radiusMeters) : 12} scrollWheelZoom={false} style={{ height }} className="rounded-xl border border-slate-200">
      <Tiles />
      {area && (
        <>
          <FitArea center={area.center} radiusMeters={area.radiusMeters} />
          <Circle center={[area.center.lat, area.center.lng]} radius={area.radiusMeters} pathOptions={{ color: "#047857", weight: 1.5, fillOpacity: 0.05, dashArray: "6" }} />
          <CircleMarker center={[area.center.lat, area.center.lng]} radius={7} pathOptions={{ color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}>
            <Tooltip>You are here</Tooltip>
          </CircleMarker>
        </>
      )}
      {areas.map((area) =>
        area.coordinates.map((polygon, index) => (
          <Polygon key={`${area.id}-${index}`} positions={polygon.map(toLeaflet)} pathOptions={{ color: "#0369a1", weight: 2, fillOpacity: 0.12 }}>
            <Tooltip>{area.name}</Tooltip>
          </Polygon>
        ))
      )}
      {points.map((point) => (
        <CircleMarker
          key={point.id}
          center={[point.location.lat, point.location.lng]}
          radius={8}
          pathOptions={{ color: point.color ?? "#b45309", fillOpacity: 0.75 }}
          eventHandlers={point.onClick ? { click: point.onClick } : undefined}
        >
          <Tooltip>{point.label}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
