import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { NearbyPlace, Place, PlaceType } from "@/lib/types";

export const NEARBY = {
  airport: { plural: "airports", radiusKm: 100 },
  railway: { plural: "railway stations", radiusKm: 30 },
  bus_stop: { plural: "bus stops", radiusKm: 10 },
} as const;
type NearbyType = keyof typeof NEARBY;

export function samePoint(p: NearbyPlace, place: Place | null) {
  return !!place && p.lat === place.point.lat && p.lng === place.point.lng;
}

const toPlace = (p: NearbyPlace): Place => ({ label: p.name, place_type: p.place_type, point: { lat: p.lat, lng: p.lng } });

/** Tapping Airport / Railway station / Bus stop lists those nearby and selects the best one. */
export function useNearby(value: Place | null, onChange: (p: Place) => void) {
  // `around` is the place the person first chose, so switching type does not drift from it.
  const [found, setFound] = useState<{ type: NearbyType; around: Place; items: NearbyPlace[] } | null>(null);
  const search = useMutation({
    mutationFn: ({ type, around }: { type: NearbyType; around: Place }) =>
      apiGet<NearbyPlace[]>(`/geo/nearby?type=${type}&lat=${around.point.lat}&lng=${around.point.lng}`),
  });
  // Stale once the field holds something else (cleared, swapped or searched again).
  const current = found && found.items.some((p) => samePoint(p, value)) ? found : null;

  const pickType = (type: PlaceType) => {
    if (!value) return;
    search.reset();
    if (!(type in NEARBY)) return onChange({ ...value, place_type: type });
    const t = type as NearbyType;
    const around = current?.around ?? value;
    onChange({ ...value, place_type: type });
    search.mutate(
      { type: t, around },
      {
        onSuccess: (items) => {
          setFound({ type: t, around, items });
          onChange(items.length ? toPlace(items[0]) : { ...around, place_type: type });
        },
      },
    );
  };

  const asked = search.variables;
  return {
    pickType,
    choose: (i: number) => current && onChange(toPlace(current.items[i])),
    reset: () => {
      search.reset();
      setFound(null);
    },
    list: current && !search.isPending && current.type === value?.place_type ? current : null,
    loading: search.isPending,
    message: search.isError
      ? errorMessage(search.error, "Could not search nearby")
      : search.data?.length === 0 && asked
        ? `No ${NEARBY[asked.type].plural} found within ${NEARBY[asked.type].radiusKm} km.`
        : null,
  };
}
