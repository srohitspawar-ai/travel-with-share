import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import MapView from "@/components/MapView";
import { apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { isRough, roughCircle, roughText } from "@/lib/fix";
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
      <p className="text-sm text-slate-300">{t.start_label} → {t.destination_label}</p>
      <p className="text-sm text-slate-300">Travelling with <b>{t.partner_name}</b>{t.vehicle ? ` · ${t.vehicle}` : ""}</p>
      <MapView
        testId="trip-map"
        className="h-96"
        fitKey={`${token}-${t.position ? 1 : 0}`}
        points={[
          { point: t.start, color: "#0EA5E9", label: "Start" },
          { point: t.destination, color: "#10B981", label: "Destination" },
          ...(t.position ? [{ point: t.position, color: "#F59E0B", label: t.name }] : []),
        ]}
        circles={roughCircle(t.position, "#F59E0B")}
        lines={t.route.length > 1 ? [{ coords: t.route, color: "#0EA5E9" }] : []}
      />
      <p data-testid="trip-status" className="text-sm text-slate-400">{t.position ? isRough(t.position.accuracy) ? `Orange dot is about where they are: ${roughText(t.position.accuracy)}.` : "Orange dot is where they are now." : `${t.name} is not sharing their location right now.`}</p>
    </div>
  );
}
