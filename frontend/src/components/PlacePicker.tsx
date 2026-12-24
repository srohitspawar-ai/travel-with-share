import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crosshair, Loader2, MapPin, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { km } from "@/lib/nearbyDirect";
import { lastSpot, refreshSpotQuietly, rememberSpot, roughSpot } from "@/lib/whereAmI";
import { cn } from "@/lib/utils";
import { errorMessage, PLACE_TYPE_LABELS } from "@/lib/format";
import type { GeoPoint, NearbyPlace, Place, PlaceResult, PlaceType } from "@/lib/types";
import { NEARBY, NEARBY_TYPES, type NearbyType, samePoint, useNearby } from "@/components/useNearby";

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
  showNearby = true,
}: {
  id: "pickup" | "destination";
  title: string;
  accent: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
  pickingOnMap?: boolean;
  onPickOnMap?: () => void;
  near?: GeoPoint | null;
  showNearby?: boolean;
}) {
  const [q, setQ] = useState("");
  // Wait for a short pause in typing, so there is one request per word and not per letter.
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTyped(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const spot = near ?? lastSpot();
  const bias = spot ? `&lat=${spot.lat}&lng=${spot.lng}` : "";
  const suggest = useQuery({
    queryKey: ["place-suggest", typed.toLowerCase(), bias],
    queryFn: () => apiGet<PlaceResult[]>(`/geo/suggest?q=${encodeURIComponent(typed)}${bias}`),
    enabled: !value && typed.length >= 3,
    placeholderData: keepPreviousData,
    staleTime: 300_000,
    retry: false,
  });
  const search = useMutation({
    mutationFn: (query: string) =>
      apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(query)}${bias}`),
    onError: (e) => toast.error(errorMessage(e, "Place search failed")),
  });
  const currentPlace = async () => {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation ? navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 }) : reject(new Error("unsupported")),
      );
      rememberSpot({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      return resultToPlace(await reversePlace({ lat: pos.coords.latitude, lng: pos.coords.longitude }));
  };
  const locate = useMutation({
    mutationFn: currentPlace,
    onSuccess: (p) => onChange(p),
    onError: () => toast.error("Could not read your location — allow location access or search instead"),
  });

  const nearby = useNearby(value, onChange);
  // A type tapped before there is any place to search around.
  const [wanted, setWanted] = useState<NearbyType | null>(null);

  const typedPlace = async (text: string) => {
    const [first] = await apiGet<PlaceResult[]>(`/geo/search?q=${encodeURIComponent(text)}${bias}`);
    if (!first) throw new Error("No place found with that name");
    return resultToPlace(first);
  };

  const pickType = (type: NearbyType) => {
    search.reset();
    // A second tap on the same type closes its list.
    if (nearby.list?.type === type) return nearby.reset();
    setWanted(type);
    const here = nearby.around;
    const text = q.trim();
    if (here) nearby.find(type, async () => here);
    else if (text.length >= 2) nearby.find(type, () => typedPlace(text));
    // Where you start is where you are. For "To", airports are listed around the start or you; the rest has to be typed.
    else if (id !== "destination" || type === "airport")
      nearby.find(type, async () => ({ label: "Near you", place_type: type, point: id === "destination" && near ? near : await roughSpot() }));
  };

  const run = () => {
    const text = q.trim();
    if (text.length < 2) return;
    search.mutate(text);
  };

  const clear = () => {
    nearby.reset();
    setWanted(null);
    setQ("");
    onChange(null);
  };
  const results = search.data ?? (q.trim().length >= 3 ? suggest.data : undefined);
  const shown = results && (results.length > 0 || search.data) ? results : null;
  const active = nearby.asked ?? nearby.list?.type ?? value?.place_type ?? wanted;
  const needsCity = !value && wanted && id === "destination" && !nearby.loading && !nearby.message && !nearby.list;

  return (
    <div className="space-y-2" data-testid={`place-picker-${id}`}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className="size-2.5 rounded-full" style={{ background: accent }} />
        {title}
      </div>

      {showNearby && (
        <div className="flex flex-wrap gap-1.5" data-testid={`${id}-types`}>
          {NEARBY_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              data-testid={`${id}-type-${t}`}
              aria-pressed={active === t}
              onClick={() => pickType(t)}
              className={cn(
                "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors",
                active === t ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400 hover:text-slate-200",
              )}
            >
              {PLACE_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      )}

      {value ? (
        <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-3">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" style={{ color: accent }} />
            <p data-testid={`${id}-selected-label`} className="min-w-0 flex-1 text-sm leading-snug text-slate-200">
              {value.label}
            </p>
            <button type="button" data-testid={`${id}-clear-button`} aria-label="Change place" onClick={clear} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
              <X className="size-4" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <Input
              data-testid={`${id}-search-input`}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                search.reset();
                nearby.reset();
              }}
              onFocus={() => void refreshSpotQuietly()}
              autoComplete="off"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  run();
                }
              }}
              placeholder="Type a place name"
              className="h-11 border-slate-700 bg-slate-900"
            />
            <Button type="button" data-testid={`${id}-search-button`} onClick={run} disabled={search.isPending} className="h-11 bg-sky-500 text-white hover:bg-sky-400">
              {search.isPending || (suggest.isFetching && q.trim().length >= 3) ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            </Button>
          </div>
          {shown && (
            <ul data-testid={`${id}-search-results`} className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
              {shown.length === 0 && <li className="p-3 text-sm text-slate-400">No places found — try a different name or pick on the map.</li>}
              {shown.map((r, i) => (
                <li key={`${r.lat},${r.lng},${i}`}>
                  <button
                    type="button"
                    data-testid={`${id}-search-result-${i}`}
                    onClick={() => {
                      const place = resultToPlace(r);
                      onChange(place);
                      // With a type button on, list that type around the chosen place.
                      if (wanted && showNearby) nearby.find(wanted, async () => place);
                      search.reset();
                      setQ("");
                    }}
                    className="w-full px-3 py-2.5 text-left transition-colors hover:bg-slate-800"
                  >
                    <p className="flex justify-between gap-3 text-sm font-medium text-slate-100">
                      {r.name}
                      {/* Tells villages with the same name apart. */}
                      {spot && <span className="shrink-0 text-xs font-normal text-slate-400">{Math.round(km(spot.lat, spot.lng, r.lat, r.lng))} km</span>}
                    </p>
                    <p className="line-clamp-2 text-xs text-slate-400">
                      {r.place_type !== "other" && `${PLACE_TYPE_LABELS[r.place_type]} · `}{r.label}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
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
        </>
      )}

      {nearby.loading && (
        <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin" /> Searching nearby {nearby.asked ? NEARBY[nearby.asked].plural : ""}…</p>
      )}
      {needsCity && <p data-testid={`${id}-nearby-hint`} className="text-xs text-sky-300">Search a city or area above and pick it to see its {NEARBY[wanted].plural}.</p>}
      {nearby.message && <p data-testid={`${id}-nearby-message`} className="text-xs text-amber-300">{nearby.message}</p>}
      {nearby.list && <p className="text-xs text-sky-300">Tap one to choose</p>}
      {nearby.list && (
        <ul data-testid={`${id}-nearby-list`} aria-label={`Nearby ${NEARBY[nearby.list.type].plural}`} className="max-h-64 divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900">
          {nearby.list.items.map((p: NearbyPlace, i) => (
            <li key={`${p.lat},${p.lng}`}>
              <button
                type="button"
                data-testid={`${id}-nearby-option-${i}`}
                aria-pressed={samePoint(p, value)}
                onClick={() => nearby.choose(i)}
                className={cn("flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-slate-800", samePoint(p, value) ? "bg-sky-500/15 text-sky-200" : "text-slate-200")}
              >
                <span>{p.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{p.distance_km} km</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
