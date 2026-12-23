import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crosshair, Loader2, MapPin, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage, PLACE_TYPE_LABELS } from "@/lib/format";
import type { GeoPoint, NearbyPlace, Place, PlaceResult, PlaceType } from "@/lib/types";
import { NEARBY, samePoint, useNearby } from "@/components/useNearby";

const TYPES = Object.keys(PLACE_TYPE_LABELS) as PlaceType[];

export function reversePlace(p: GeoPoint) {
  return apiGet<PlaceResult>(`/geo/reverse?lat=${p.lat}&lng=${p.lng}`);
}

export function resultToPlace(r: PlaceResult): Place {
  return { label: r.name && !r.label.startsWith(r.name) ? `${r.name}, ${r.label}` : r.label, place_type: r.place_type, point: { lat: r.lat, lng: r.lng } };
}

export default function PlacePicker({
  id,
  title,
  accent,
  value,
  onChange,
  pickingOnMap,
  onPickOnMap,
  near,
}: {
  id: "pickup" | "destination";
  title: string;
  accent: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
  pickingOnMap?: boolean;
  onPickOnMap?: () => void;
  near?: GeoPoint | null;
}) {
  const [q, setQ] = useState("");
  const search = useMutation({
    mutationFn: (query: string) =>
      apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(query)}${near ? `&lat=${near.lat}&lng=${near.lng}` : ""}`),
    onError: (e) => toast.error(errorMessage(e, "Place search failed")),
  });
  const locate = useMutation({
    mutationFn: async () => {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation ? navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 }) : reject(new Error("unsupported")),
      );
      return reversePlace({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    },
    onSuccess: (r) => onChange(resultToPlace(r)),
    onError: () => toast.error("Could not read your location — allow location access or search instead"),
  });

  const nearby = useNearby(value, onChange);

  const run = () => {
    if (q.trim().length >= 2) search.mutate(q.trim());
  };

  return (
    <div className="space-y-2" data-testid={`place-picker-${id}`}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className="size-2.5 rounded-full" style={{ background: accent }} />
        {title}
      </div>

      {value ? (
        <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-3">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" style={{ color: accent }} />
            <p data-testid={`${id}-selected-label`} className="min-w-0 flex-1 text-sm leading-snug text-slate-200">
              {value.label}
            </p>
            <button type="button" data-testid={`${id}-clear-button`} aria-label="Change place" onClick={() => { nearby.reset(); onChange(null); }} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
              <X className="size-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                data-testid={`${id}-type-${t}`}
                onClick={() => nearby.pickType(t)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors",
                  value.place_type === t ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400 hover:text-slate-200",
                )}
              >
                {PLACE_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
          {nearby.loading && (
            <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin" /> Searching nearby…</p>
          )}
          {nearby.message && <p data-testid={`${id}-nearby-message`} className="text-xs text-amber-300">{nearby.message}</p>}
          {nearby.list && (
            <select
              data-testid={`${id}-nearby-select`}
              aria-label={`Nearby ${NEARBY[nearby.list.type].plural}`}
              value={nearby.list.items.findIndex((p: NearbyPlace) => samePoint(p, value))}
              onChange={(e) => nearby.choose(Number(e.target.value))}
              className="h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white [color-scheme:dark]"
            >
              {nearby.list.items.map((p, i) => (
                <option key={`${p.lat},${p.lng}`} value={i}>
                  {p.name} · {p.distance_km} km
                </option>
              ))}
            </select>
          )}
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <Input
              data-testid={`${id}-search-input`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  run();
                }
              }}
              placeholder="Airport, station, bus stop, office, address…"
              className="h-11 border-slate-700 bg-slate-900"
            />
            <Button type="button" data-testid={`${id}-search-button`} onClick={run} disabled={search.isPending} className="h-11 bg-sky-500 text-white hover:bg-sky-400">
              {search.isPending ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {onPickOnMap && <button
              type="button"
              data-testid={`${id}-pick-on-map-button`}
              onClick={onPickOnMap}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                pickingOnMap ? "border-amber-500 bg-amber-500/15 text-amber-300" : "border-slate-700 text-slate-300 hover:border-slate-500",
              )}
            >
              <MapPin className="size-3.5" />
              {pickingOnMap ? "Tap the map now…" : "Pick on map"}
            </button>}
            {id !== "destination" && <button
              type="button"
              data-testid={`${id}-use-location-button`}
              onClick={() => locate.mutate()}
              disabled={locate.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:border-slate-500"
            >
              {locate.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Crosshair className="size-3.5" />}
              Use my location
            </button>}
          </div>
          {search.data && (
            <ul data-testid={`${id}-search-results`} className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
              {search.data.length === 0 && <li className="p-3 text-sm text-slate-400">No places found — try a different name or pick on the map.</li>}
              {search.data.map((r, i) => (
                <li key={`${r.lat},${r.lng},${i}`}>
                  <button
                    type="button"
                    data-testid={`${id}-search-result-${i}`}
                    onClick={() => {
                      onChange(resultToPlace(r));
                      search.reset();
                      setQ("");
                    }}
                    className="w-full px-3 py-2.5 text-left transition-colors hover:bg-slate-800"
                  >
                    <p className="text-sm font-medium text-slate-100">{r.name}</p>
                    <p className="line-clamp-1 text-xs text-slate-400">
                      {PLACE_TYPE_LABELS[r.place_type]} · {r.label}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
