/** Where the person is, roughly: used to put close places first. Never asks for permission by itself unless told to. */
import type { GeoPoint } from "@/lib/types";

const KEY = "last-spot";

export function lastSpot(): GeoPoint | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as GeoPoint | null;
    return p && typeof p.lat === "number" && typeof p.lng === "number" ? p : null;
  } catch {
    return null;
  }
}

/** Kept on this phone only, rounded to about 1 km. */
export function rememberSpot(p: GeoPoint) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ lat: Math.round(p.lat * 100) / 100, lng: Math.round(p.lng * 100) / 100 }));
  } catch {
    // private window: nothing is remembered
  }
}

/** A quick, rough position. Exact GPS is slow indoors and is not needed to list what is around. */
export function roughSpot(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    const give = () => {
      const last = lastSpot();
      if (last) resolve(last);
      else reject(new Error("Allow location, or type your city in the box."));
    };
    if (!navigator.geolocation) return give();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        rememberSpot(p);
        resolve(p);
      },
      give,
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 12_000 },
    );
  });
}

/** Refreshes the remembered spot only if location is already allowed, so typing never opens a permission question. */
export async function refreshSpotQuietly() {
  try {
    const { state } = await navigator.permissions.query({ name: "geolocation" });
    if (state === "granted") await roughSpot();
  } catch {
    // not supported, or no position: the last known spot is used
  }
}
