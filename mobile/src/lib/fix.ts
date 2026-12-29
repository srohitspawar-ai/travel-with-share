/** Phone positions come with an accuracy: GPS is within metres, "approximate" can be kilometres off. */
import { formatKm } from "@/lib/format";

/** Worse than this is shown as an area, not as an exact place. */
const ROUGH_M = 200;

export const isRough = (accuracy?: number | null): accuracy is number => accuracy != null && accuracy > ROUGH_M;
export const roughText = (accuracy: number) => `not exact, can be ${formatKm(accuracy / 1000)} away`;

/** The area a rough position stands for, to draw on the map. */
export function roughCircle(p: { lat: number; lng: number; accuracy?: number | null } | null | undefined, color: string) {
  return p && isRough(p.accuracy) ? [{ center: { lat: p.lat, lng: p.lng }, radius_m: p.accuracy, color }] : [];
}
