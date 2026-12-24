import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import MapView from "@/components/MapView";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import RoughLocationHelp from "@/components/RoughLocationHelp";
import { betterFix, isRough, roughCircle, roughText, type Fix } from "@/lib/fix";
import { errorMessage, formatKm } from "@/lib/format";
import type { GeoPoint, StartState, TrackState } from "@/lib/types";

function straightKm(a: GeoPoint, b: GeoPoint) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Both travellers' live positions on the journey map. Sharing is off until you turn it on. */
export default function LiveTrack({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const qc = useQueryClient();
  const [sharing, setSharing] = useState(false);
  const start = useQuery({ queryKey: ["start-code", connectionId], queryFn: () => apiGet<StartState>(`/connections/${connectionId}/start`), retry: false });
  const q = useQuery({
    queryKey: ["track", connectionId],
    queryFn: () => apiGet<TrackState>(`/connections/${connectionId}/location`),
    refetchInterval: 5000,
    retry: false,
  });

  useEffect(() => {
    if (!sharing) return;
    const url = `/connections/${connectionId}/location`;
    let last: Fix | null = null;
    let sentAt = 0;
    let stopped = false;
    const stop = (message: string) => {
      toast.error(message);
      setSharing(false);
    };
    const send = () => {
      if (!last || stopped) return;
      sentAt = Date.now();
      apiPost<{ ended: boolean }>(url, { lat: last.lat, lng: last.lng, accuracy: last.accuracy })
        .then((r) => {
          if (!r.ended) return qc.invalidateQueries({ queryKey: ["track", connectionId] });
          stopped = true;
          toast.success("You have reached — ride completed");
          setSharing(false);
          return qc.invalidateQueries();
        })
        .catch((e) => !stopped && stop(errorMessage(e, "Could not share your location")));
    };
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const before = last;
        last = betterFix(last, p);
        // A clearly better position is sent at once, so a rough first dot is corrected quickly.
        if (Date.now() - sentAt > 5000 || (before && last.accuracy < before.accuracy / 2)) send();
      },
      (e) => e.code === e.PERMISSION_DENIED && stop("Allow location access to share where you are"),
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    // The position may not change for a while (waiting at the pickup), so keep it fresh.
    const beat = window.setInterval(send, 20_000);
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(beat);
      apiDelete(url)
        .then(() => qc.invalidateQueries({ queryKey: ["track", connectionId] }))
        .catch(() => {});
    };
  }, [sharing, connectionId, qc]);

  const t = q.data;
  const people = t?.people ?? [];
  const me = people.find((p) => p.is_me);
  const otherLive = people.find((p) => !p.is_me);

  return (
    <section data-testid="live-track" className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <h2 className="flex items-center gap-2 font-heading font-bold text-white"><LocateFixed className="size-5 text-emerald-400" /> Live location</h2>
      {q.isError && <p className="text-sm text-slate-400">{errorMessage(q.error, "Live location is unavailable right now.")}</p>}
      {t && (
        <>
          <MapView
            testId="live-map"
            className="h-72"
            fitKey={`${connectionId}-${people.length}`}
            points={[
              { point: t.start, color: "#0EA5E9", label: "Start" },
              { point: t.destination, color: "#10B981", label: "Destination" },
              ...people.map((p) => ({ point: { lat: p.lat, lng: p.lng }, color: p.is_me ? "#F59E0B" : "#D946EF", label: p.is_me ? "You" : p.name })),
            ]}
            circles={people.flatMap((p) => roughCircle(p, p.is_me ? "#F59E0B" : "#D946EF"))}
            lines={t.route.length > 1 ? [{ coords: t.route, color: "#0EA5E9" }] : []}
          />
          <ul className="space-y-1 text-sm">
            {people.map((p) => (
              <li key={p.user_id} data-testid={`live-person-${p.is_me ? "me" : "partner"}`} className="flex items-center gap-2 text-slate-200">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.is_me ? "#F59E0B" : "#D946EF" }} />
                <span>
                  {p.is_me ? "You" : p.name} · {formatKm(straightKm(p, t.destination))} to destination (straight line)
                  {isRough(p.accuracy) && <span className="block text-xs text-amber-300">Place is {roughText(p.accuracy)}</span>}
                </span>
              </li>
            ))}
            {!otherLive && <li className="text-slate-400">{otherName} is not sharing right now.</li>}
          </ul>
          {sharing && me && isRough(me.accuracy) && <RoughLocationHelp accuracy={me.accuracy} />}
          <Button
            type="button"
            data-testid="live-share-button"
            onClick={() => (sharing ? setSharing(false) : navigator.geolocation ? setSharing(true) : toast.error("This browser cannot read your location"))}
            className={sharing ? "w-full bg-rose-500 text-white hover:bg-rose-400" : "w-full bg-emerald-500 text-white hover:bg-emerald-400"}
          >
            {sharing ? "Stop sharing my location" : "Share my live location"}
          </Button>
          {start.data?.started && <p data-testid="live-auto-end" className="rounded-lg bg-emerald-500/10 p-2.5 text-sm text-emerald-200">Keep this page open with location shared. The ride completes by itself when you reach.</p>}
          <p className="text-xs text-slate-400">Only {otherName} can see it. It works while this page is open and stops when you leave.</p>
        </>
      )}
    </section>
  );
}
