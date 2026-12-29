/** Everything of mine that is going on. A copy of frontend/src/lib/useNow.ts. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import { useMe } from "./auth";
import { formatDeparture, shortPlace } from "./format";
import { activeParcel, PARCEL_STATUS, type ParcelSummary, type Trip } from "./goods";
import { rideState } from "./rideTime";
import type { LiveConnection, Ride } from "./types";

export interface NowItem {
  id: string;
  to: string;
  title: string;
  text: string;
  /** Somebody waits for this person's answer: shown first and in amber. */
  answer?: boolean;
}

export const rideAsksMe = (c: LiveConnection, me: string) => c.status === "pending" && c.host_id === me;
export const parcelAsksMe = (p: ParcelSummary) => p.status === "requested" && !p.mine;
export const LIVE = { queryKey: ["connections", "live"], queryFn: () => apiGet<LiveConnection[]>("/connections/live"), refetchInterval: 15_000 };
const route = (from: string, to: string) => `${shortPlace(from)} → ${shortPlace(to)}`;

export function useMyGoods() {
  const trips = useQuery({ queryKey: ["goods", "trips", "mine", "all"], queryFn: () => apiGet<Trip[]>("/goods/trips/mine?all=true"), refetchInterval: 30_000 });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 30_000 });
  return { trips, parcels };
}
export function splitGoods(trips: Trip[], parcels: ParcelSummary[], past: boolean) {
  return { trips: trips.filter((t) => (t.status === "open" && !t.over) !== past), parcels: parcels.filter((p) => activeParcel(p) !== past) };
}

export function useNow() {
  const me = useMe();
  const live = useQuery(LIVE);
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
        ? { id: c.id, to: `/requests/${c.id}`, title: `${other} wants to join your ride`, text: "Tap to answer", answer: true }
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
  const all = [live, rides, goods.trips, goods.parcels];
  return { items, waiting: items.filter((i) => i.answer).length, loading: all.some((q) => q.isLoading), failed: all.some((q) => q.isError), refetch: () => all.forEach((q) => void q.refetch()) };
}

/** The time now, for text that changes by itself. */
export function useTick(every = 20_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
