/** Help near the road. Asks our server; if it is slow or turned away, the phone asks OpenStreetMap itself.
 *  A copy of frontend/src/lib/roadHelp.ts; same rules as backend/lib/roadhelp.py. */
import { apiGet } from "@/lib/api";
import { foodsOf, vegLabel, type Veg } from "@/lib/food";
import { km } from "@/lib/distance";

export type HelpKind = "mechanic" | "petrol" | "cng" | "electric" | "hospital" | "hotel" | "food" | "police";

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
  /** Only for electric chargers, when the map knows it: "CCS2, Type 2. For cars" */
  plugs?: string;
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
  cng: ['["amenity"="fuel"]', "CNG pump"],
  electric: ['["amenity"="charging_station"]', "Electric charger"],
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

/** The gas companies' own pumps, and any pump with CNG in its name. */
const CNG_NAME = /\b(cng|mngl|mgl|igl|mahanagar gas|indraprastha gas|maharashtra natural gas|gujarat gas|adani (total )?gas|torrent gas)\b/i;
const PLUGS = [["type2_combo", "CCS2"], ["type2", "Type 2"], ["type2_cable", "Type 2"], ["chademo", "CHAdeMO"], ["gb_dc", "GB/T"], ["typem", "15 amp socket"], ["typed", "5 amp socket"]] as const;

/** Petrol pumps and CNG pumps are one thing on the map. This tells them apart. */
function sells(kind: HelpKind, tags: Record<string, string>): boolean {
  if (kind === "electric") return tags.access !== "private" && tags.access !== "no";
  if (kind !== "petrol" && kind !== "cng") return true;
  const says = [tags.name, tags["name:en"], tags.brand, tags.operator].join(" ");
  const named = CNG_NAME.test(says);
  if (kind === "cng") return tags["fuel:cng"] === "yes" || (named && tags["fuel:cng"] !== "no");
  const other = Object.entries(tags).some(([k, v]) => k.startsWith("fuel:") && k !== "fuel:cng" && k !== "fuel:lpg" && v === "yes");
  return other || !named || /petrol|diesel/i.test(says);
}

/** Only what the map really says. */
function plugsOf(tags: Record<string, string>): string {
  const fits = new Set(PLUGS.filter(([key]) => !["no", "0"].includes(tags[`socket:${key}`] ?? "no")).map(([, word]) => word));
  const cars = tags.motorcar === "yes", bikes = tags.motorcycle === "yes" || tags.scooter === "yes";
  const who = cars && bikes ? "cars and bikes" : cars ? "cars" : bikes ? "bikes" : "";
  return [[...fits].join(", "), who && `For ${who}`].filter(Boolean).join(". ");
}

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
      if (!sells(kind, tags)) return [];
      const company = kind === "electric" ? tags.operator || tags.network : "";
      const name = (tags["name:en"] || tags.name || tags.brand || company || KINDS[kind][1]).trim();
      const charger = kind === "electric" ? { plugs: plugsOf(tags) } : {};
      const food = kind === "food" ? { id: e.type && e.id ? `${e.type}/${e.id}` : null, veg: vegLabel(tags), foods: foodsOf(tags) } : {};
      return [{ name, lat: at.lat, lng: at.lon, away: km(lat, lng, at.lat, at.lon), phones: phonesOf(tags), ...food, ...charger }];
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
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 10_000);
      const res = await fetch(server, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(data)}`, signal: stop.signal }).finally(() => clearTimeout(timer));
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

/** The first list that has places. Empty when both looked and found none; an error when nobody could look. */
function firstFull(asks: Promise<HelpPlace[]>[]): Promise<HelpPlace[]> {
  return new Promise((resolve, reject) => {
    let left = asks.length, empty = false;
    const done = () => { if (--left === 0) empty ? resolve([]) : reject(new Error("Search is busy")); };
    for (const ask of asks) ask.then((list) => { if (list.length) resolve(list); else { empty = true; done(); } }, done);
  });
}

async function within(kind: HelpKind, lat: number, lng: number, radius: number): Promise<HelpPlace[]> {
  const server = apiGet<HelpPlace[]>(`/geo/help?kind=${kind}&lat=${lat}&lng=${lng}&km=${radius}`).then((list) => list.filter((p) => p.distance_km <= radius));
  const slow = new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), SERVER_MS));
  // The phone joins in when the server fails, finds nothing, or takes too long.
  const own = Promise.race([server.then((l) => (l.length ? "ok" as const : "none" as const), () => "failed" as const), slow]).then((r) => (r === "ok" ? server : direct(kind, lat, lng, radius)));
  return firstFull([server, own]);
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
