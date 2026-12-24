import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError, apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { nearbyDirect } from "@/lib/nearbyDirect";
import type { NearbyPlace, Place, PlaceType } from "@/lib/types";

export const NEARBY = {
  airport: { plural: "airports", radiusKm: 250 },
  railway: { plural: "railway stations", radiusKm: 30 },
  bus_stop: { plural: "bus stops", radiusKm: 10 },
} as const;
export type NearbyType = keyof typeof NEARBY;
export const NEARBY_TYPES = Object.keys(NEARBY) as NearbyType[];
export const isNearbyType = (t: PlaceType): t is NearbyType => t in NEARBY;

export function samePoint(p: NearbyPlace, place: Place | null) {
  return !!place && p.lat === place.point.lat && p.lng === place.point.lng;
}

const toPlace = (p: NearbyPlace): Place => ({ label: p.name, place_type: p.place_type, point: { lat: p.lat, lng: p.lng } });

/** Lists the airports / stations / bus stops near a place and selects the best one. */
export function useNearby(value: Place | null, onChange: (p: Place) => void) {
  // `around` is the place the person started from, so switching type does not drift from it.
  const [found, setFound] = useState<{ type: NearbyType; around: Place; items: NearbyPlace[] } | null>(null);
  const search = useMutation({
    mutationFn: async ({ type, around }: { type: NearbyType; around: () => Promise<Place> }) => {
      const center = await around();
      const items = await apiGet<NearbyPlace[]>(`/geo/nearby?type=${type}&lat=${center.point.lat}&lng=${center.point.lng}`).catch(() =>
        nearbyDirect(type, center.point.lat, center.point.lng),
      );
      return { type, around: center, items };
    },
  });
  // Stale once the field holds something else (cleared, swapped or searched again).
  const current = found && found.items.some((p) => samePoint(p, value)) ? found : null;

  const find = (type: NearbyType, around: () => Promise<Place>) => {
    search.reset();
    search.mutate(
      { type, around },
      {
        onSuccess: (r) => {
          setFound(r);
          if (r.items.length) onChange(toPlace(r.items[0]));
        },
      },
    );
  };

  const asked = search.variables;
  return {
    find,
    around: current?.around ?? value,
    asked: search.isPending ? asked?.type : undefined,
    choose: (i: number) => current && onChange(toPlace(current.items[i])),
    reset: () => {
      search.reset();
      setFound(null);
    },
    list: current && !search.isPending && current.type === value?.place_type ? current : null,
    loading: search.isPending,
    message: search.isError
      ? search.error instanceof ApiError
        ? errorMessage(search.error, "Could not search nearby")
        : search.error.message
      : search.data?.items.length === 0 && asked
        ? `No ${NEARBY[asked.type].plural} found within ${NEARBY[asked.type].radiusKm} km.`
        : null,
  };
}
