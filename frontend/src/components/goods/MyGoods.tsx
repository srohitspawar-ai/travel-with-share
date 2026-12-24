import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import TripMenu from "@/components/goods/TripMenu";
import { apiGet } from "@/lib/api";
import { formatDeparture, formatMoney } from "@/lib/format";
import { PARCEL_STATUS, type ParcelSummary, type Trip } from "@/lib/goods";

const HEADING = "font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase";
const CARD = "block space-y-1 rounded-2xl border border-slate-800 bg-[#111827] p-4";

/** Everything I did in Goods: trips I published, parcels I sent and parcels I carry. */
export function useMyGoods() {
  const trips = useQuery({ queryKey: ["goods", "trips", "mine", "all"], queryFn: () => apiGet<Trip[]>("/goods/trips/mine?all=true"), refetchInterval: 30_000 });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 30_000 });
  return { trips, parcels };
}

const activeTrip = (t: Trip) => t.status === "open" && !t.over;
export const activeParcel = (p: ParcelSummary) => p.status === "requested" || p.status === "accepted" || p.status === "picked";

export function splitGoods(trips: Trip[], parcels: ParcelSummary[], past: boolean) {
  return { trips: trips.filter((t) => activeTrip(t) !== past), parcels: parcels.filter((p) => activeParcel(p) !== past) };
}

export default function MyGoods({ past }: { past: boolean }) {
  const { trips, parcels } = useMyGoods();
  const shown = splitGoods(trips.data ?? [], parcels.data ?? [], past);
  const rows = (title: string, list: ParcelSummary[], testId: string) =>
    list.length > 0 && (
      <section className="space-y-3" data-testid={testId}>
        <h2 className={HEADING}>{title}</h2>
        {list.map((p) => (
          <Link key={p.id} to={`/goods/parcels/${p.id}${p.mine && p.status === "picked" ? "?map=1" : ""}`} className={`${CARD} hover:border-slate-600`}>
            <p className="flex justify-between gap-2 text-sm font-semibold text-white">{p.what} <span className={`shrink-0 ${p.status === "declined" || p.status === "cancelled" ? "text-rose-300" : "text-emerald-300"}`}>{PARCEL_STATUS[p.status]}</span></p>
            <p className="text-xs text-slate-400">{p.from_label.split(",")[0]} → {p.to_label.split(",")[0]} · {formatDeparture(p.departure_at)}</p>
            <p className="text-xs text-slate-400">{p.mine ? "Carried by" : "Sent by"} {p.other_name}{p.price > 0 && ` · ${formatMoney(p.price, "INR")}`}</p>
            {p.mine && p.status === "picked" && <p className="pt-1 text-sm font-semibold text-emerald-300">See where it is on the map →</p>}
          </Link>
        ))}
      </section>
    );
  return (
    <>
      {(trips.isError || parcels.isError) && <p className="text-sm text-rose-300">Could not load your goods.</p>}
      {shown.trips.length > 0 && (
        <section className="space-y-3" data-testid="goods-published">
          <h2 className={HEADING}>Goods trips I published</h2>
          {shown.trips.map((t) => (
            <div key={t.id} className={CARD}>
              <div className="flex items-start justify-between gap-2 text-sm font-semibold text-white">
                <span className="min-w-0 flex-1">{t.pickup.label.split(",")[0]} → {t.destination.label.split(",")[0]}</span>
                <span className={`shrink-0 ${t.status === "cancelled" ? "text-rose-300" : "text-emerald-300"}`}>{t.status === "cancelled" ? "Cancelled" : t.status === "completed" || t.over ? "Finished" : new Date(t.departure_at) < new Date() ? "On the way" : "Open"}</span>
                <TripMenu trip={t} />
              </div>
              <p className="text-xs text-slate-400">{formatDeparture(t.departure_at)} · {t.free_kg} of {t.space_kg} kg free{t.price > 0 && ` · ${formatMoney(t.price, "INR")}`}</p>
              {!past && <Link to="/goods?tab=carry" className="inline-block pt-1 text-sm text-sky-300">See who wants to send →</Link>}
            </div>
          ))}
        </section>
      )}
      {rows("Parcels I carry", shown.parcels.filter((p) => !p.mine), "goods-carried")}
      {rows("Parcels I sent", shown.parcels.filter((p) => p.mine), "goods-sent")}
    </>
  );
}
