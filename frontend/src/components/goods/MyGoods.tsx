import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { formatDeparture, formatMoney } from "@/lib/format";
import { PARCEL_STATUS, type ParcelSummary, type Trip } from "@/lib/goods";

const HEADING = "font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase";
const CARD = "block space-y-1 rounded-2xl border border-slate-800 bg-[#111827] p-4";

/** Everything I did in Goods: trips I published, parcels I sent and parcels I carry. */
export function useMyGoods() {
  const trips = useQuery({ queryKey: ["goods", "trips", "mine", "all"], queryFn: () => apiGet<Trip[]>("/goods/trips/mine?all=true") });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 30_000 });
  return { trips, parcels };
}

export default function MyGoods() {
  const { trips, parcels } = useMyGoods();
  const rows = (title: string, list: ParcelSummary[], testId: string) =>
    list.length > 0 && (
      <section className="space-y-3" data-testid={testId}>
        <h2 className={HEADING}>{title}</h2>
        {list.map((p) => (
          <Link key={p.id} to={`/goods/parcels/${p.id}`} className={`${CARD} hover:border-slate-600`}>
            <p className="flex justify-between gap-2 text-sm font-semibold text-white">{p.what} <span className="shrink-0 text-emerald-300">{PARCEL_STATUS[p.status]}</span></p>
            <p className="text-xs text-slate-400">{p.from_label.split(",")[0]} → {p.to_label.split(",")[0]} · {formatDeparture(p.departure_at)}</p>
            <p className="text-xs text-slate-400">{p.mine ? "Carried by" : "Sent by"} {p.other_name} · {formatMoney(p.price, "INR")}</p>
          </Link>
        ))}
      </section>
    );
  return (
    <>
      {(trips.isError || parcels.isError) && <p className="text-sm text-rose-300">Could not load your goods.</p>}
      {!!trips.data?.length && (
        <section className="space-y-3" data-testid="goods-published">
          <h2 className={HEADING}>Goods trips I published</h2>
          {trips.data.map((t) => (
            <div key={t.id} className={CARD}>
              <p className="flex justify-between gap-2 text-sm font-semibold text-white">
                {t.pickup.label.split(",")[0]} → {t.destination.label.split(",")[0]}
                <span className="shrink-0 text-emerald-300">{t.status === "cancelled" ? "Cancelled" : new Date(t.departure_at) < new Date() ? "Finished" : "Open"}</span>
              </p>
              <p className="text-xs text-slate-400">{formatDeparture(t.departure_at)} · {t.free_kg} of {t.space_kg} kg free · {formatMoney(t.price, "INR")}</p>
              <Link to="/goods?tab=carry" className="inline-block pt-1 text-sm text-sky-300">See who wants to send →</Link>
            </div>
          ))}
        </section>
      )}
      {rows("Parcels I carry", parcels.data?.filter((p) => !p.mine) ?? [], "goods-carried")}
      {rows("Parcels I sent", parcels.data?.filter((p) => p.mine) ?? [], "goods-sent")}
    </>
  );
}
