import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import RoughLocationHelp from "@/components/RoughLocationHelp";
import { betterFix, isRough, type Fix } from "@/lib/fix";
import type { ParcelSummary } from "@/lib/goods";

const SEND_EVERY = 15_000; // checked this often, even when parked
const STILL_HERE = 180_000; // a parked phone may report nothing new for this long
const MIN_GAP = 10_000; // and never sent more often than this
const OFF_KEY = "truck-tracker-off";

function wasStopped() {
  try {
    return sessionStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

/** While a carrier has a parcel on board, every page of the website sends the truck's place to those senders.
 *  A web page cannot do this with the phone locked or the browser in the background, so the screen is kept on. */
export default function TruckTracker() {
  const parcels = useQuery({
    queryKey: ["goods", "parcels"],
    queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"),
    refetchInterval: (q) => (q.state.data?.some((p) => p.status === "picked") ? 30_000 : false),
  });
  const onBoard = parcels.data?.filter((p) => !p.mine && p.status === "picked").length ?? 0;
  const [stopped, setStopped] = useState(wasStopped);
  const [denied, setDenied] = useState(false);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const on = onBoard > 0 && !stopped;

  useEffect(() => {
    if (!on || !navigator.geolocation) return;
    let last: Fix | null = null;
    let sentAt = 0;
    let ended = false; // after Stop, late answers from the phone are ignored
    const send = () => {
      // Older than this and the phone has lost its position: the sender then sees "Last seen", not "Live".
      if (ended || !last || Date.now() - last.at > STILL_HERE || Date.now() - sentAt < MIN_GAP) return;
      sentAt = Date.now();
      apiPost("/goods/location", { lat: last.lat, lng: last.lng, accuracy: last.accuracy }).catch(() => {});
    };
    const got = (p: GeolocationPosition) => {
      setDenied(false);
      last = betterFix(last, p);
      setAccuracy(last.accuracy);
      send();
    };
    const failed = (e: GeolocationPositionError) => e.code === e.PERMISSION_DENIED && setDenied(true);
    const watch = navigator.geolocation.watchPosition(got, failed, { enableHighAccuracy: true });
    // A parked truck may give no new readings, so ask again to show it is still there.
    const timer = setInterval(() => {
      send();
      navigator.geolocation.getCurrentPosition(got, () => {}, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 12_000 });
    }, SEND_EVERY);

    let lock: WakeLockSentinel | null = null;
    const keepScreenOn = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (ended) l.release().catch(() => {});
          else lock = l;
        },
        () => {}, // low battery or not allowed: tracking still works while the screen is on
      );
    };
    keepScreenOn();
    document.addEventListener("visibilitychange", keepScreenOn);
    return () => {
      ended = true;
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", keepScreenOn);
      lock?.release().catch(() => {});
    };
  }, [on]);

  if (!onBoard) return null;
  const toggle = () => {
    const next = !stopped;
    setStopped(next);
    try {
      if (next) sessionStorage.setItem(OFF_KEY, "1");
      else sessionStorage.removeItem(OFF_KEY);
    } catch {
      // private window: the choice lasts until the page is closed
    }
  };
  return (
    <div className="mb-4 space-y-2">
    <div data-testid="truck-tracker" className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${on && !denied ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-100" : "border-rose-500/60 bg-rose-500/10 text-rose-100"}`}>
      <MapPin className={`size-5 shrink-0 ${on && !denied ? "animate-pulse text-emerald-400" : "text-rose-400"}`} />
      <p className="min-w-0 flex-1">
        {denied ? "Location is blocked. Allow it in your phone settings so the sender can track the parcel." : on ? "Sharing live location with the sender. Keep this website open on your screen." : "Live location is off. The sender cannot track the parcel."}
      </p>
      <button type="button" data-testid="truck-tracker-toggle" onClick={toggle} className="min-h-10 shrink-0 px-2 font-semibold underline">{on ? "Stop" : "Start"}</button>
    </div>
    {on && !denied && isRough(accuracy) && <RoughLocationHelp accuracy={accuracy} />}
    </div>
  );
}
