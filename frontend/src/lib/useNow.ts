import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { splitGoods, useMyGoods } from "@/components/goods/MyGoods";
import { rideState } from "@/components/RideTime";
import { apiGet } from "@/lib/api";
import { formatDeparture } from "@/lib/format";
import { PARCEL_STATUS, type ParcelSummary } from "@/lib/goods";
import type { LiveConnection, Ride } from "@/lib/types";

export interface NowItem {
  id: string;
  to: string;
  title: string;
  text: string;
  /** Somebody waits for this person's answer: shown first and in amber. */
  answer?: boolean;
}

/** One rule for "waits for my answer", so Home, the menu numbers and Goods always agree. */
export const rideAsksMe = (c: LiveConnection, me?: string) => c.status === "pending" && c.host_id === me;
export const parcelAsksMe = (p: ParcelSummary) => p.status === "requested" && !p.mine;

export const LIVE = { queryKey: ["connections", "live"], queryFn: () => apiGet<LiveConnection[]>("/connections/live") };

const town = (label: string) => label.split(",")[0];
const route = (from: string, to: string) => `${town(from)} → ${town(to)}`;

/** Everything of mine that is going on, from rides and goods together. */
export function useNow() {
  const me = useUser().user?.id;
  const live = useQuery({ ...LIVE, refetchInterval: 15_000 });
  const rides = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const goods = useMyGoods();
  const connections = live.data ?? [];
  const { trips, parcels } = splitGoods(goods.trips.data ?? [], goods.parcels.data ?? [], false);
  const inUse = new Set(connections.flatMap((c) => [c.from_ride.id, c.to_ride.id]));

  const items: NowItem[] = [
    ...connections.map((c): NowItem => {
      const host = c.host_id === me;
      const other = host ? c.requester_name : c.host_name;
      const theirs = host ? c.from_ride : c.to_ride;
      const where = route(theirs.pickup_label, theirs.destination_label);
      if (c.status === "confirmed") return { id: c.id, to: `/requests/${c.id}`, title: `Your ride with ${other}`, text: rideState(c)?.text ?? where };
      return rideAsksMe(c, me)
        ? { id: c.id, to: "/requests", title: `${other} wants to join your ride`, text: "Tap to answer", answer: true }
        : { id: c.id, to: `/requests/${c.id}`, title: c.status === "pending" ? `Waiting for ${other} to answer` : `Your ride with ${other}`, text: where };
    }),
    ...parcels.map((p): NowItem =>
      parcelAsksMe(p)
        ? { id: p.id, to: `/goods/parcels/${p.id}`, title: `${p.other_name} wants to send a parcel`, text: "Tap to answer", answer: true }
        : { id: p.id, to: `/goods/parcels/${p.id}`, title: `Parcel: ${p.what}`, text: PARCEL_STATUS[p.status] }),
    ...(rides.data ?? [])
      .filter((r) => !r.from_interest && (r.status === "active" || r.status === "full") && !inUse.has(r.id))
      .map((r): NowItem => ({ id: r.id, to: "/my-rides?type=rides", title: "Your published ride", text: `${route(r.pickup.label, r.destination.label)}, ${formatDeparture(r.departure_at)}` })),
    ...trips.map((t): NowItem => ({ id: t.id, to: "/goods?tab=carry", title: "Your truck trip", text: `${route(t.pickup.label, t.destination.label)}, ${t.free_kg} kg free` })),
  ].sort((a, b) => Number(!!b.answer) - Number(!!a.answer));

  const loading = live.isLoading || rides.isLoading || goods.trips.isLoading || goods.parcels.isLoading;
  const failed = live.isError || rides.isError || goods.trips.isError || goods.parcels.isError;
  return { items, waiting: items.filter((i) => i.answer).length, loading, failed };
}
