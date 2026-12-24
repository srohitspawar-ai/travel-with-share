/** Backup for "nearby": the phone asks OpenStreetMap itself when our server is turned away.
 *  Same rules as backend/lib/nearby.py. */
import type { NearbyPlace } from "@/lib/types";

const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const RADIUS_KM = { airport: 100, railway: 30, bus_stop: 10 } as const;
const MAX_RESULTS = { airport: 10, railway: 30, bus_stop: 40 } as const;
type Kind = keyof typeof RADIUS_KM;

interface Element {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function query(kind: Kind, lat: number, lng: number) {
  const around = `(around:${RADIUS_KM[kind] * 1000},${lat},${lng})`;
  const body =
    kind === "airport"
      ? `nwr["aeroway"="aerodrome"]["name"]${around};out center;`
      : kind === "railway"
        ? `nwr["railway"~"^(station|halt)$"]["name"]["station"!~"subway|light_rail|monorail"]${around};out center;`
        : `(nwr["amenity"="bus_station"]["name"]${around};node["highway"="bus_stop"]["name"]${around};);out center;`;
  return `[out:json][timeout:15];${body}`;
}

export function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function parseNearby(kind: Kind, lat: number, lng: number, elements: Element[]): NearbyPlace[] {
  const found = elements.flatMap((e) => {
    const tags = e.tags ?? {};
    const at = e.center ?? e;
    const name = (tags["name:en"] || tags.name || "").trim();
    if (!name || at.lat == null || at.lon == null) return [];
    const label = kind === "airport" && tags.iata ? `${name} (${tags.iata})` : name;
    // Airports with flight codes first; stations and stops simply nearest first.
    const rank = kind === "airport" && !tags.iata ? 1 : 0;
    const distance = km(lat, lng, at.lat, at.lon);
    return [{ rank, distance, name, place: { label, name: label, lat: at.lat, lng: at.lon, place_type: kind, distance_km: Math.round(distance * 10) / 10 } }];
  });
  found.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  const seen = new Set<string>();
  return found
    .filter((f) => !seen.has(f.name.toLowerCase()) && !!seen.add(f.name.toLowerCase()))
    .slice(0, MAX_RESULTS[kind])
    .map((f) => f.place);
}

export async function nearbyDirect(kind: Kind, lat: number, lng: number): Promise<NearbyPlace[]> {
  for (const server of SERVERS) {
    try {
      const res = await fetch(server, { method: "POST", body: new URLSearchParams({ data: query(kind, lat, lng) }), signal: AbortSignal.timeout(15_000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { elements?: Element[]; remark?: string };
      if (data.elements && !data.remark) return parseNearby(kind, lat, lng, data.elements);
    } catch {
      // try the next server
    }
  }
  throw new Error("Nearby search is busy. Type the name in the box, or use Pick on map.");
}
