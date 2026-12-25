import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import SendTab from "@/components/goods/SendTab";
import CarrierTab from "@/components/goods/CarrierTab";
import { activeParcel } from "@/components/goods/MyGoods";
import { apiGet } from "@/lib/api";
import { parcelAsksMe } from "@/lib/useNow";
import { cn } from "@/lib/utils";
import { formatDeparture } from "@/lib/format";
import { PARCEL_STATUS, type GoodsMe, type ParcelSummary } from "@/lib/goods";

const TABS = [["send", "Send a parcel"], ["carry", "I have space"], ["mine", "My parcels"]] as const;

export default function Goods() {
  // The tab lives in the address, so links to a tab also work from this same page.
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "send";
  const setTab = (id: string) => setParams(id === "send" ? {} : { tab: id }, { replace: true });
  const me = useQuery({ queryKey: ["goods", "me"], queryFn: () => apiGet<GoodsMe>("/goods/me"), refetchInterval: 30_000 });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 15_000 });
  // Delivered, refused and cancelled parcels are only in My rides > Past.
  const active = parcels.data?.filter(activeParcel) ?? [];
  const waiting = parcels.data?.filter(parcelAsksMe).length ?? 0;
  return (
    <div className="space-y-4" data-testid="goods-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">Send goods</h1>
        <p className="text-sm text-slate-400">Trucks and tempos with free space carry your parcel.</p>
      </div>
      {me.data?.is_admin && <Link to="/admin/documents" data-testid="goods-admin-link" className="block rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-3 text-sm font-semibold text-fuchsia-200">Admin: verify carriers →</Link>}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" data-testid={`goods-tab-${id}`} onClick={() => setTab(id)} className={cn("min-h-10 rounded-lg px-1 text-xs font-semibold", tab === id ? "bg-sky-500 text-white" : "text-slate-400")}>
            {label}{id === "mine" && waiting > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{waiting}</span>}
          </button>
        ))}
      </div>
      {me.isError && <p className="text-sm text-rose-300">Could not load Goods.</p>}
      {tab === "send" && <SendTab />}
      {tab === "carry" && me.data && <CarrierTab carrier={me.data.carrier} />}
      {tab === "mine" && (
        <div className="space-y-2">
          {parcels.isError && <p className="text-sm text-rose-300">Could not load your parcels.</p>}
          {parcels.data && active.length === 0 && <p data-testid="no-active-parcels" className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-sm text-slate-300">No active parcels.</p>}
          {active.map((p) => (
            <Link key={p.id} to={`/goods/parcels/${p.id}${p.mine && p.status === "picked" ? "?map=1" : ""}`} data-testid={`parcel-row-${p.id}`} className="block space-y-1 rounded-2xl border border-slate-800 bg-[#111827] p-4 hover:border-slate-600">
              <p className="flex justify-between gap-2 text-sm font-semibold text-white">{p.what} <span className="shrink-0 text-emerald-300">{PARCEL_STATUS[p.status]}</span></p>
              <p className="text-xs text-slate-400">{p.from_label.split(",")[0]} → {p.to_label.split(",")[0]} · {formatDeparture(p.departure_at)}</p>
              <p className="text-xs text-slate-400">{p.mine ? "Carried by" : "Sent by"} {p.other_name}</p>
              {p.mine && p.status === "picked" && <p className="pt-1 text-sm font-semibold text-emerald-300">See where it is on the map →</p>}
            </Link>
          ))}
          <Link to="/my-rides?type=goods&when=past" data-testid="past-parcels-link" className="block py-2 text-center text-sm text-sky-300">See finished parcels →</Link>
        </div>
      )}
    </div>
  );
}
