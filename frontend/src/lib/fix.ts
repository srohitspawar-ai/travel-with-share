/** Phone positions come with an accuracy: GPS is within metres, Wi-Fi or "approximate" can be kilometres off. */
import { formatKm } from "@/lib/format";

export interface Fix {
  lat: number;
  lng: number;
  accuracy: number;
  at: number;
}

const GOOD_FOR = 30_000;
/** Worse than this is shown as an area, not as an exact place. */
const ROUGH_M = 200;

/** Keeps a recent exact position when a rough one arrives after it. */
export function betterFix(last: Fix | null, p: GeolocationPosition): Fix {
  const next = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() };
  return !last || next.accuracy <= Math.max(last.accuracy, 50) || next.at - last.at > GOOD_FOR ? next : last;
}

export const isRough = (accuracy?: number | null): accuracy is number => accuracy != null && accuracy > ROUGH_M;
export const roughText = (accuracy: number) => `not exact, can be ${formatKm(accuracy / 1000)} away`;

/** The area a rough position stands for, to draw on the map. */
export function roughCircle(p: { lat: number; lng: number; accuracy?: number | null } | null | undefined, color: string) {
  return p && isRough(p.accuracy) ? [{ center: { lat: p.lat, lng: p.lng }, radius_m: p.accuracy, color }] : [];
}
