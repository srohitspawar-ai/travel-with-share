import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { ChevronRight } from "lucide-react";
import { splitGoods, useMyGoods } from "@/components/goods/MyGoods";
import { rideState } from "@/components/RideTime";
import { apiGet } from "@/lib/api";
import { formatDeparture } from "@/lib/format";
import { PARCEL_STATUS } from "@/lib/goods";
import type { LiveConnection, Ride } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Item {
  id: string;
  to: string;
  title: string;
  text: string;
  /** Somebody waits for this person's answer: shown first and in amber. */
  answer?: boolean;
}

const town = (label: string) => label.split(",")[0];
const route = (from: string, to: string) => `${town(from)} → ${town(to)}`;

/** Everything of mine that is going on: one tap to open it, whatever menu it lives in. */
export default function NowList() {
  const me = useUser().user?.id;
  const live = useQuery({ queryKey: ["connections", "live"], queryFn: () => apiGet<LiveConnection[]>("/connections/live"), refetchInterval: 15_000 });
  const rides = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const goods = useMyGoods();
  const connections = live.data ?? [];
  const { trips, parcels } = splitGoods(goods.trips.data ?? [], goods.parcels.data ?? [], false);
  const inUse = new Set(connections.flatMap((c) => [c.from_ride.id, c.to_ride.id]));

  const items: Item[] = [
    ...connections.map((c): Item => {
      const host = c.host_id === me;
      const other = host ? c.requester_name : c.host_name;
      const theirs = host ? c.from_ride : c.to_ride;
      const where = route(theirs.pickup_label, theirs.destination_label);
      if (c.status === "confirmed") return { id: c.id, to: `/requests/${c.id}`, title: `Your ride with ${other}`, text: rideState(c)?.text ?? where };
      return host
        ? { id: c.id, to: "/requests", title: `${other} wants to join your ride`, text: "Tap to answer", answer: true }
        : { id: c.id, to: `/requests/${c.id}`, title: `Waiting for ${other} to answer`, text: where };
    }),
    ...parcels.map((p): Item =>
      !p.mine && p.status === "requested"
        ? { id: p.id, to: `/goods/parcels/${p.id}`, title: `${p.other_name} wants to send a parcel`, text: "Tap to answer", answer: true }
        : { id: p.id, to: `/goods/parcels/${p.id}`, title: `Parcel: ${p.what}`, text: PARCEL_STATUS[p.status] }),
    ...(rides.data ?? [])
      .filter((r) => !r.from_interest && (r.status === "active" || r.status === "full") && !inUse.has(r.id))
      .map((r): Item => ({ id: r.id, to: "/my-rides?type=rides", title: "Your published ride", text: `${route(r.pickup.label, r.destination.label)}, ${formatDeparture(r.departure_at)}` })),
    ...trips.map((t): Item => ({ id: t.id, to: "/goods?tab=carry", title: "Your truck trip", text: `${route(t.pickup.label, t.destination.label)}, ${t.free_kg} kg free` })),
  ].sort((a, b) => Number(!!b.answer) - Number(!!a.answer));

  if (!items.length) return null;
  return (
    <section data-testid="home-now" className="space-y-2">
      <h2 className="font-heading text-lg font-bold text-white">Going on now</h2>
      {items.map((i) => (
        <Link key={i.id} to={i.to} data-testid={`home-now-${i.id}`} className={cn("flex min-h-16 items-center gap-3 rounded-2xl border p-4 transition-colors", i.answer ? "border-amber-500 bg-amber-500/10 hover:bg-amber-500/20" : "border-slate-800 bg-[#111827] hover:border-slate-600")}>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-white">{i.title}</span>
            <span className={cn("block text-sm", i.answer ? "font-semibold text-amber-300" : "text-slate-300")}>{i.text}</span>
          </span>
          <ChevronRight className="size-6 shrink-0 text-slate-400" />
        </Link>
      ))}
    </section>
  );
}
