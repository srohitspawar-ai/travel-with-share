import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { RouteLines } from "@/components/RideCard";
import { apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { TripView } from "@/lib/types";

/** The page family open from "Share my trip". No sign-in needed. */
export default function TrackTrip() {
  const { token = "" } = useParams();
  const q = useQuery({ queryKey: ["trip", token], queryFn: () => apiGet<TripView>(`/track/${token}`), refetchInterval: 10_000, retry: false });
  const t = q.data;
  if (q.isError) return <p data-testid="trip-ended" className="py-10 text-center text-sm text-slate-300">{errorMessage(q.error, "This trip is not available")}</p>;
  if (!t) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;
  return (
    <div className="space-y-3" data-testid="trip-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">{t.name}'s trip</h1>
      <p className="text-sm text-slate-300">Travelling with <b>{t.partner_name}</b>{t.vehicle ? ` · ${t.vehicle}` : ""}</p>
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4"><RouteLines pickup={t.start_label} destination={t.destination_label} /></div>
      <p data-testid="trip-status" className="text-sm text-slate-400">This trip is on. The page closes by itself when the ride ends.</p>
    </div>
  );
}
