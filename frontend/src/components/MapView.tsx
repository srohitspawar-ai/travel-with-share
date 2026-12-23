import { useEffect, useState } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoPoint } from "@/lib/types";
import GoogleMapView, { GOOGLE_MAPS_BROWSER_KEY } from "./GoogleMapView";

export interface MapPoint {
  point: GeoPoint;
  color: string;
  label: string;
}
export interface MapCircle {
  center: GeoPoint;
  radius_m: number;
  color: string;
}
export interface MapLine {
  coords: number[][]; // [[lng, lat]]
  color: string;
  dashed?: boolean;
}

const INDIA_CENTER: LatLngExpression = [20.5937, 78.9629];

const GEOAPIFY_KEY = (import.meta.env.VITE_GEOAPIFY_API_KEY as string | undefined)?.trim() ?? "";
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OSM_TILES = { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_CREDIT };
const GEOAPIFY_TILES = {
  url: `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(GEOAPIFY_KEY)}`,
  attribution: `Powered by <a href="https://www.geoapify.com/">Geoapify</a> | ${OSM_CREDIT}`,
};

function FitBounds({ bounds, fitKey }: { bounds: [number, number][]; fitKey?: string }) {
  const map = useMap();
  const key = fitKey ?? JSON.stringify(bounds);
  useEffect(() => {
    if (bounds.length === 1) map.setView(bounds[0], 14);
    else if (bounds.length > 1) map.fitBounds(bounds as LatLngBoundsExpression, { padding: [28, 28] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function ClickHandler({ onClick }: { onClick: (p: GeoPoint) => void }) {
  useMapEvents({ click: (e) => onClick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export default function MapView({
  points = [],
  circles = [],
  lines = [],
  onMapClick,
  className = "h-64",
  testId = "map-view",
  fitKey,
}: {
  points?: MapPoint[];
  circles?: MapCircle[];
  lines?: MapLine[];
  onMapClick?: (p: GeoPoint) => void;
  className?: string;
  testId?: string;
  fitKey?: string;
}) {
  const bounds: [number, number][] = [
    ...points.map((p) => [p.point.lat, p.point.lng] as [number, number]),
    ...lines.flatMap((l) => l.coords.map(([lng, lat]) => [lat, lng] as [number, number])),
  ];
  // Geoapify when a key is set; back to OpenStreetMap if its tiles fail to load.
  const [geoapifyFailed, setGeoapifyFailed] = useState(false);
  const tiles = GEOAPIFY_KEY && !geoapifyFailed ? GEOAPIFY_TILES : OSM_TILES;
  if (GOOGLE_MAPS_BROWSER_KEY)
    return (
      <div data-testid={testId} data-map-provider="google" className={`relative isolate overflow-hidden rounded-2xl border border-slate-800 ${className}`}>
        <GoogleMapView points={points} circles={circles} lines={lines} onMapClick={onMapClick} />
      </div>
    );
  return (
    <div data-testid={testId} data-map-provider={tiles === GEOAPIFY_TILES ? "geoapify" : "openstreetmap"} className={`relative isolate overflow-hidden rounded-2xl border border-slate-800 ${className}`}>
      <MapContainer center={INDIA_CENTER} zoom={5} className="h-full w-full" scrollWheelZoom={false} attributionControl>
        <TileLayer
          key={tiles.url}
          className={tiles === OSM_TILES ? "osm-dark" : ""}
          attribution={tiles.attribution}
          url={tiles.url}
          maxZoom={19}
          eventHandlers={tiles === GEOAPIFY_TILES ? { tileerror: () => setGeoapifyFailed(true) } : {}}
        />
        {circles.map((c, i) => (
          <Circle key={`c${i}`} center={[c.center.lat, c.center.lng]} radius={c.radius_m} pathOptions={{ color: c.color, fillColor: c.color, fillOpacity: 0.12, weight: 1.5 }} />
        ))}
        {lines.map((l, i) => (
          <Polyline
            key={`l${i}`}
            positions={l.coords.map(([lng, lat]) => [lat, lng] as [number, number])}
            pathOptions={{ color: l.color, weight: 4, opacity: 0.9, dashArray: l.dashed ? "6 8" : undefined }}
          />
        ))}
        {points.map((p, i) => (
          <CircleMarker key={`p${i}`} center={[p.point.lat, p.point.lng]} radius={7} pathOptions={{ color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 1 }}>
            <Tooltip direction="top" offset={[0, -6]}>{p.label}</Tooltip>
          </CircleMarker>
        ))}
        <FitBounds bounds={bounds} fitKey={fitKey} />
        {onMapClick && <ClickHandler onClick={onMapClick} />}
      </MapContainer>
    </div>
  );
}
