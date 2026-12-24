import { useEffect, useRef, useState } from "react";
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

const at = (p: Place | null) => (p ? `${p.point.lat},${p.point.lng}` : "");

/** Lists the airports / stations / bus stops near a place. Nothing is selected until the person taps one. */
export function useNearby(value: Place | null, onChange: (p: Place) => void) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  // `shownFor` is what the field held when the list opened: the list closes once that changes.
  const [found, setFound] = useState<{ type: NearbyType; around: Place; items: NearbyPlace[]; shownFor: string } | null>(null);
  // The place the person started from, so trying another type does not drift from it.
  const [origin, setOrigin] = useState<{ around: Place; picked: string } | null>(null);
  const search = useMutation({
    mutationFn: async ({ type, around }: { type: NearbyType; around: () => Promise<Place> }) => {
      const center = await around();
      const items = await apiGet<NearbyPlace[]>(`/geo/nearby?type=${type}&lat=${center.point.lat}&lng=${center.point.lng}`).catch(() =>
        nearbyDirect(type, center.point.lat, center.point.lng),
      );
      return { type, around: center, items };
    },
  });

  const find = (type: NearbyType, around: () => Promise<Place>) => {
    setFound(null);
    search.reset();
    search.mutate({ type, around }, { onSuccess: (r) => setFound({ ...r, shownFor: at(latest.current) }) });
  };
  const reset = () => {
    search.reset();
    setFound(null);
  };

  const asked = search.variables;
  const list = found && found.items.length > 0 && !search.isPending && found.shownFor === at(value) ? found : null;
  return {
    find,
    around: origin && origin.picked === at(value) ? origin.around : value,
    asked: search.isPending ? asked?.type : undefined,
    choose: (i: number) => {
      if (!list) return;
      const place = toPlace(list.items[i]);
      setOrigin({ around: list.around, picked: at(place) });
      reset();
      onChange(place);
    },
    reset,
    list,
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
