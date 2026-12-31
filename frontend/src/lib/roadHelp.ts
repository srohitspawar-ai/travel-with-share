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
/** The usual distance, and how far to look by itself when nothing is that close. */
export const USUAL_KM = 5;
const FAR_KM = 30;
export const MAX_KM = 50;
/** The most places in one list. The page shows them a few at a time. */
export const MOST = 200;
/** How long our server may take before the phone starts its own search beside it. */
const SERVER_MS = 5_000;

function phonesOf(tags: Record<string, string>) {
  const out: string[] = [];
  for (const key of ["phone", "contact:phone", "mobile", "contact:mobile"])
    for (const part of (tags[key] ?? "").split(/[;,/]/)) {
      const number = part.replace(/[^\d+]/g, "");
      if (/^\+?\d{8,14}$/.test(number)) out.push(number);
    }
  return out;
}

/** "+918321234567" is hard to read and to copy by hand: "+91 83212 34567" */
export const phoneText = (n: string) => n.replace(/^(\+91)?(\d{5})(\d{5})$/, (_, code, a, b) => `${code ? "+91 " : ""}${a} ${b}`);

/** Numbers the map gives to hotels with different names. They reach the wrong place, so nobody should call them. */
function repeated(found: { name: string; phones: string[] }[]) {
  const names = new Map<string, Set<string>>();
  for (const { name, phones } of found)
    for (const n of phones) names.set(n.slice(-10), (names.get(n.slice(-10)) ?? new Set()).add(name.toLowerCase()));
  return new Set([...names].filter(([, who]) => who.size > 1).map(([n]) => n));
}

export function parseHelp(kind: HelpKind, lat: number, lng: number, elements: Element[]): HelpPlace[] {
  const found = elements
    .flatMap((e) => {
      const tags = e.tags ?? {};
      const at = e.center ?? e;
      if (at.lat == null || at.lon == null) return [];
      const name = (tags["name:en"] || tags.name || tags.brand || KINDS[kind][1]).trim();
      const food = kind === "food" ? { id: e.type && e.id ? `${e.type}/${e.id}` : null, veg: vegLabel(tags), foods: foodsOf(tags) } : {};
      return [{ name, lat: at.lat, lng: at.lon, away: km(lat, lng, at.lat, at.lon), phones: phonesOf(tags), ...food }];
    })
    .sort((a, b) => a.away - b.away);
  const wrong = kind === "hotel" ? repeated(found) : new Set<string>();
  const out: HelpPlace[] = [];
  for (const { away, phones, ...rest } of found) {
    const p = { ...rest, phone: phones.find((n) => !wrong.has(n.slice(-10))) ?? null };
    if (out.length === MOST) break;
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

/** A wide circle in a city holds thousands of places, so look close by first. */
async function direct(kind: HelpKind, lat: number, lng: number, radius: number) {
  if (radius <= 2 * USUAL_KM) return osm(kind, lat, lng, radius);
  const near = await osm(kind, lat, lng, USUAL_KM);
  return near.length >= MOST ? near : osm(kind, lat, lng, radius).catch(() => near);
}

class Empty extends Error {}
const orEmpty = (list: HelpPlace[]) => {
  if (!list.length) throw new Empty();
  return list;
};

async function within(kind: HelpKind, lat: number, lng: number, radius: number): Promise<HelpPlace[]> {
  const server = apiGet<HelpPlace[]>(`/geo/help?kind=${kind}&lat=${lat}&lng=${lng}&km=${radius}`).then((list) => orEmpty(list.filter((p) => p.distance_km <= radius)));
  const slow = new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), SERVER_MS));
  // The phone joins in when the server fails, finds nothing, or takes too long. The first list with places wins.
  const own = Promise.race([server.then(() => "ok" as const, () => "failed" as const), slow]).then((r) => (r === "ok" ? server : direct(kind, lat, lng, radius).then(orEmpty)));
  try {
    return await Promise.any([server, own]);
  } catch (e) {
    if (e instanceof AggregateError && e.errors.some((x) => x instanceof Empty)) return [];
    throw new Error("Search is busy");
  }
}

export interface Found { places: HelpPlace[]; km: number }

/** `typed` is the distance the person chose. Without it, an empty answer close by widens by itself: on a highway help may be far. */
export async function findHelp(kind: HelpKind, lat: number, lng: number, typed: number | null): Promise<Found> {
  const places = await within(kind, lat, lng, typed ?? USUAL_KM);
  if (places.length || typed) return { places, km: typed ?? USUAL_KM };
  const far = await within(kind, lat, lng, FAR_KM);
  return { places: far, km: FAR_KM };
}

/** What was typed in the km box, as a distance that can be searched. */
export const toKm = (text: string) => (/^\d+$/.test(text) && Number(text) > 0 ? Math.min(MAX_KM, Number(text)) : null);
export const widerThan = (km: number) => [10, 25, MAX_KM].find((n) => n > km) ?? null;
/** "12 places within 8 km of Kharadi" */
export const countText = (n: number, km: number, place?: string) => `${n >= MOST ? `The nearest ${n}` : n} ${n === 1 ? "place" : "places"} within ${km} km${place ? ` of ${place}` : ""}`;

/** Google Maps at this hotel, where its photos are. The map position picks the right one of many with the same name. */
export const photosUrl = (p: Pick<HelpPlace, "name" | "lat" | "lng">) => `https://www.google.com/maps/search/${encodeURIComponent(p.name)}/@${p.lat},${p.lng},17z`;
