import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { useMyGoods } from "@/components/goods/MyGoods";
import { apiGet } from "@/lib/api";
import { formatDeparture } from "@/lib/format";
import { PARCEL_STATUS } from "@/lib/goods";
import type { Connection, Ride } from "@/lib/types";

const OVER = ["completed", "cancelled"];
const short = (label: string) => label.split(",")[0];

/** My rides and goods that are not finished yet. Shows nothing when there are none. */
export default function ActiveRides() {
  const me = useUser().user?.id;
  const rides = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const conns = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 30_000 });
  const { trips, parcels } = useMyGoods();
  if (!rides.data || !conns.data) return null;

  const mine = new Map(rides.data.map((r) => [r.id, r]));
  const shared = conns.data.filter((c) => c.status === "confirmed" || c.status === "accepted");
  const vehicleId = (c: Connection) => c.vehicle_ride_id ?? (c.to_ride.participation !== "join" ? c.to_ride.id : c.from_ride.id);
  const joined = shared.filter((c) => !mine.has(vehicleId(c)));
  const asPassenger = new Set(joined.flatMap((c) => [c.from_ride.id, c.to_ride.id]));

  const items = [
    ...joined
      .filter((c) => ![c.from_ride.id, c.to_ride.id].some((id) => OVER.includes(mine.get(id)?.status ?? "")))
      .map((c) => {
        const ride = vehicleId(c) === c.to_ride.id ? c.to_ride : c.from_ride;
        const owner = c.host_id === me ? c.requester_name : c.host_name;
        return { key: c.id, to: `/requests/${c.id}`, tag: "You joined", title: `${owner}'s ride`, sub: `${short(ride.pickup_label)} → ${short(ride.destination_label)} · ${formatDeparture(ride.departure_at)}` };
      }),
    ...rides.data
      .filter((r) => !r.from_interest && !asPassenger.has(r.id) && !OVER.includes(r.status))
      .map((r) => ({ key: r.id, to: "/my-rides?type=rides", tag: "You published", title: `${short(r.pickup.label)} → ${short(r.destination.label)}`, sub: formatDeparture(r.departure_at) })),
    ...(trips.data ?? [])
      .filter((t) => t.status === "open" && new Date(t.departure_at) > new Date())
      .map((t) => ({ key: t.id, to: "/goods?tab=carry", tag: "Goods trip", title: `${short(t.pickup.label)} → ${short(t.destination.label)}`, sub: formatDeparture(t.departure_at) })),
    ...(parcels.data ?? [])
      .filter((p) => p.status === "requested" || p.status === "accepted" || p.status === "picked")
      .map((p) => ({ key: p.id, to: `/goods/parcels/${p.id}`, tag: `Parcel · ${PARCEL_STATUS[p.status]}`, title: p.what, sub: `${short(p.from_label)} → ${short(p.to_label)}` })),
  ];
  if (!items.length) return null;

  return (
    <section className="space-y-2" data-testid="active-rides">
      <h2 className="font-heading text-sm font-semibold uppercase tracking-wide text-slate-400">Your active rides</h2>
      {items.map((i) => (
        <Link key={i.key} to={i.to} className="block rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 hover:border-emerald-400">
          <p className="flex justify-between gap-2 text-sm font-semibold text-white">{i.title} <span className="shrink-0 text-xs text-emerald-200">{i.tag}</span></p>
          <p className="text-xs text-slate-300">{i.sub}</p>
        </Link>
      ))}
    </section>
  );
}
