import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LocateFixed, MapPin } from "lucide-react";
import MapView from "@/components/MapView";
import { Button } from "@/components/ui/button";
import { km } from "@/lib/nearbyDirect";
import { isRough, roughCircle, roughText } from "@/lib/fix";
import type { Parcel } from "@/lib/goods";

const LIVE_MS = 60_000;

function ago(ms: number) {
  const min = Math.floor(ms / 60_000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ${min % 60} min ago`;
}

/** Sender's view: one button, then a map that keeps updating (the parcel reloads every 10 seconds). */
export default function WhereIsParcel({ parcel: p }: { parcel: Parcel }) {
  const [params] = useSearchParams();
  const [open, setOpen] = useState(params.get("map") === "1");
  const [fit, setFit] = useState(0);
  if (p.status !== "picked" && !p.position) return null;
  if (!open)
    return (
      <Button data-testid="where-is-parcel" onClick={() => setOpen(true)} className="h-12 w-full bg-emerald-500 text-base text-white hover:bg-emerald-400">
        <MapPin className="size-5" /> Where is my parcel?
      </Button>
    );
  const age = p.position_at ? Math.max(0, Date.now() - new Date(p.position_at).getTime()) : null;
  const live = age !== null && age < LIVE_MS;
  return (
    <div data-testid="parcel-tracking" className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-3">
      <div className="flex items-center justify-between gap-2">
        {p.position ? (
          <p data-testid="tracking-state" className={`flex items-center gap-2 text-sm font-semibold ${live ? "text-emerald-300" : "text-amber-200"}`}>
            <span className={`size-2.5 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-amber-400"}`} />
            {live ? "Live now" : `Last seen ${ago(age ?? 0)}`}
          </p>
        ) : (
          <p data-testid="tracking-state" className="text-sm text-amber-200">Waiting for the carrier's location…</p>
        )}
        <button type="button" data-testid="tracking-close" onClick={() => setOpen(false)} className="min-h-9 px-2 text-xs text-slate-400 underline">Hide map</button>
      </div>
      <MapView
        testId="parcel-map"
        className="h-80"
        // Fits once, so following the truck never undoes the sender's own zoom.
        fitKey={`${p.id}-${!!p.position}-${fit}`}
        points={[
          { point: p.pickup_point, color: "#0EA5E9", label: "Pickup" },
          { point: p.drop_point, color: "#10B981", label: "Drop" },
          ...(p.position ? [{ point: p.position, color: "#F59E0B", label: "Your parcel" }] : []),
        ]}
        circles={roughCircle(p.position, "#F59E0B")}
      />
      {p.position && isRough(p.position.accuracy) && <p data-testid="tracking-rough" className="text-xs text-amber-300">Place is {roughText(p.position.accuracy)}</p>}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
        <p>{p.position ? `About ${Math.round(km(p.position.lat, p.position.lng, p.drop_point.lat, p.drop_point.lng))} km in a straight line to the drop` : "The orange dot is your parcel."}</p>
        <button type="button" data-testid="tracking-recenter" onClick={() => setFit((n) => n + 1)} className="flex min-h-9 shrink-0 items-center gap-1.5 text-sky-300"><LocateFixed className="size-4" /> Show all</button>
      </div>
      {p.position && !live && <p className="text-xs text-slate-400">The carrier's phone may be locked, offline or on a call. You can call them below.</p>}
    </div>
  );
}
