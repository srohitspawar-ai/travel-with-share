/** Help near the road. Asks our server; if it is slow or turned away, the phone asks OpenStreetMap itself.
 *  Same rules as backend/lib/roadhelp.py. */
import { apiGet } from "@/lib/api";
import { foodsOf, vegLabel, type Veg } from "@/lib/food";
import { km } from "@/lib/nearbyDirect";

export type HelpKind = "mechanic" | "petrol" | "hospital" | "hotel" | "food" | "police";

export interface HelpPlace {
  name: string;
  lat: number;
  lng: number;
  distance_km: number;
  phone: string | null;
  /** Only for food. `id` is the map's number for the place, stars belong to it. */
  id?: string | null;
  veg?: Veg | null;
  foods?: string;
}

interface Element {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const KINDS: Record<HelpKind, [filter: string, noName: string]> = {
  mechanic: ['["shop"~"^(car_repair|motorcycle_repair|tyres)$"]', "Mechanic"],
  petrol: ['["amenity"="fuel"]', "Petrol pump"],
  hospital: ['["amenity"~"^(hospital|clinic)$"]', "Hospital"],
  hotel: ['["tourism"~"^(hotel|guest_house|motel|hostel)$"]', "Hotel"],
  food: ['["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]', "Restaurant"],
  police: ['["amenity"="police"]', "Police station"],
};
const NEAR_KM = 5;
const FAR_KM = 30;
const ENOUGH = 5;
const MAX_RESULTS = 20;
const MAX_FOOD = 200;
/** How long our server may take before the phone starts its own search beside it. */
const SERVER_MS = 5_000;

function phoneOf(tags: Record<string, string>) {
  for (const key of ["phone", "contact:phone", "mobile", "contact:mobile"])
    for (const part of (tags[key] ?? "").split(/[;,/]/)) {
      const number = part.replace(/[^\d+]/g, "");
      if (/^\+?\d{8,14}$/.test(number)) return number;
    }
  return null;
}

export function parseHelp(kind: HelpKind, lat: number, lng: number, elements: Element[]): HelpPlace[] {
  const found = elements
    .flatMap((e) => {
      const tags = e.tags ?? {};
      const at = e.center ?? e;
      if (at.lat == null || at.lon == null) return [];
      const name = (tags["name:en"] || tags.name || tags.brand || KINDS[kind][1]).trim();
      const food = kind === "food" ? { id: e.type && e.id ? `${e.type}/${e.id}` : null, veg: vegLabel(tags), foods: foodsOf(tags) } : {};
      return [{ name, lat: at.lat, lng: at.lon, away: km(lat, lng, at.lat, at.lon), phone: phoneOf(tags), ...food }];
    })
    .sort((a, b) => a.away - b.away);
  const out: HelpPlace[] = [];
  for (const { away, ...p } of found) {
    if (out.length === (kind === "food" ? MAX_FOOD : MAX_RESULTS)) break;
    const twin = out.find((o) => o.name.toLowerCase() === p.name.toLowerCase() && km(o.lat, o.lng, p.lat, p.lng) < 0.2);
    if (!twin) out.push({ ...p, distance_km: Math.round(away * 10) / 10 });
    else if (twin.id && p.id && p.id < twin.id) twin.id = p.id;
  }
  return out;
}

async function osm(kind: HelpKind, lat: number, lng: number, radius: number): Promise<HelpPlace[]> {
  const data = `[out:json][timeout:15];nwr${KINDS[kind][0]}(around:${radius * 1000},${lat},${lng});out center;`;
  for (const server of SERVERS) {
    try {
      const res = await fetch(server, { method: "POST", body: new URLSearchParams({ data }), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: Element[]; remark?: string };
      if (json.elements && !json.remark) return parseHelp(kind, lat, lng, json.elements);
    } catch {
      // try the next server
    }
  }
  throw new Error("Search is busy");
}

async function direct(kind: HelpKind, lat: number, lng: number) {
  const near = await osm(kind, lat, lng, NEAR_KM);
  return near.length >= ENOUGH ? near : osm(kind, lat, lng, FAR_KM).catch(() => near);
}

class Empty extends Error {}
const orEmpty = (list: HelpPlace[]) => {
  if (!list.length) throw new Empty();
  return list;
};

export async function findHelp(kind: HelpKind, lat: number, lng: number): Promise<HelpPlace[]> {
  const server = apiGet<HelpPlace[]>(`/geo/help?kind=${kind}&lat=${lat}&lng=${lng}`).then(orEmpty);
  const slow = new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), SERVER_MS));
  // The phone joins in when the server fails, finds nothing, or takes too long. The first list with places wins.
  const own = Promise.race([server.then(() => "ok" as const, () => "failed" as const), slow]).then((r) => (r === "ok" ? server : direct(kind, lat, lng).then(orEmpty)));
  try {
    return await Promise.any([server, own]);
  } catch (e) {
    if (e instanceof AggregateError && e.errors.some((x) => x instanceof Empty)) return [];
    throw new Error("Search is busy");
  }
}
