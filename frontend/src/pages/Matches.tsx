import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Compass, Loader2, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import MapView from "@/components/MapView";
import RadiusSelector from "@/components/RadiusSelector";
import InterestButton from "@/components/InterestButton";
import ShareRideButton from "@/components/ShareRideButton";
import RideCard, { CONN_STATUS_STYLE, EmptyState, StatusPill } from "@/components/RideCard";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatKm } from "@/lib/format";
import { useDebounced } from "@/lib/useDebounced";
import type { Connection, ConnectionCreate, Match, Ride, RidePreferences } from "@/lib/types";

const DETOURS = [0.5, 1, 2, 3, 5, 10];

function Metric({ label, value, good, testId }: { label: string; value: string; good: boolean; testId: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1.5">
      <p className="text-[10px] tracking-wide text-slate-500 uppercase">{label}</p>
      <p data-testid={testId} className={cn("font-mono text-sm", good ? "text-emerald-300" : "text-amber-300")}>{value}</p>
    </div>
  );
}

function MatchCard({ match, myRide, selected, onSelect }: { match: Match; myRide: Ride; selected: boolean; onSelect: () => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const b = match.breakdown;
  const p = myRide.preferences;
  const send = useMutation({
    mutationFn: (body: ConnectionCreate) => apiPost<Connection>("/connections", body),
    onSuccess: () => {
      toast.success(`Request sent to ${match.ride.owner_name}`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["matches"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send the request")),
  });

  return (
    <div className={cn("rounded-2xl transition-shadow", selected && "ring-2 ring-indigo-500")} onClick={onSelect}>
      <RideCard
        ride={match.ride}
        invite
        testId={`match-card-${match.ride.id}`}
        action={
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="relative size-12 shrink-0">
                <svg viewBox="0 0 36 36" className="size-12 -rotate-90">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#1E293B" strokeWidth="3" />
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke={b.score >= 70 ? "#10B981" : b.score >= 45 ? "#0EA5E9" : "#F59E0B"} strokeWidth="3" strokeDasharray={`${(b.score / 100) * 97.4} 97.4`} strokeLinecap="round" />
                </svg>
                <span data-testid={`match-score-${match.ride.id}`} className="absolute inset-0 flex items-center justify-center font-heading text-sm font-bold">{Math.round(b.score)}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Match score · best order: <span className="text-slate-200">{b.drop_order.replaceAll("A", "you").replaceAll("B", match.ride.owner_name)}</span>
              </p>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <Metric testId={`match-overlap-${match.ride.id}`} label="Route overlap" value={`${Math.round(b.route_overlap_pct)}%`} good={b.route_overlap_pct >= 60} />
              <Metric testId={`match-dest-${match.ride.id}`} label="Destination" value={formatKm(b.dest_distance_km)} good={b.dest_distance_km * 1000 <= p.dest_radius_m / 2} />
              <Metric testId={`match-pickup-${match.ride.id}`} label="Pickup" value={formatKm(b.pickup_distance_km)} good={b.pickup_distance_km * 1000 <= p.pickup_radius_m / 2} />
              <Metric testId={`match-detour-${match.ride.id}`} label="Extra detour" value={formatKm(b.detour_km)} good={b.detour_km <= p.max_detour_km / 2} />
              <Metric testId={`match-direction-${match.ride.id}`} label="Direction" value={`${Math.round(b.direction_diff_deg)}° apart`} good={b.direction_diff_deg <= 30} />
              <Metric testId={`match-time-${match.ride.id}`} label="Departure gap" value={`${Math.round(b.departure_gap_min)} min`} good={b.departure_gap_min <= 20} />
            </div>
            {match.connection_status ? (
              <div className="flex items-center justify-between">
                <StatusPill testId={`match-connection-status-${match.ride.id}`} className={CONN_STATUS_STYLE[match.connection_status]}>{CONNECTION_STATUS_LABELS[match.connection_status]}</StatusPill>
                <Link to={`/requests/${match.connection_id}`} data-testid={`match-open-request-${match.ride.id}`} className="text-sm font-medium text-sky-400 hover:text-sky-300">Open request →</Link>
              </div>
            ) : (
              <InterestButton ride={match.ride} fromRideId={myRide.id} testId={`match-send-request-${match.ride.id}`} />
            )}
          </div>
        }
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-slate-800 bg-[#111827]" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Ask {match.ride.owner_name} to share</DialogTitle>
            <DialogDescription>They'll see your route and can accept or decline. You'll agree on the fare before the ride is confirmed.</DialogDescription>
          </DialogHeader>
          <Textarea data-testid="request-message-input" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} placeholder="e.g. Landing 10:40 at T1, one cabin bag" className="border-slate-700 bg-slate-900" />
          <DialogFooter>
            <Button data-testid="request-send-confirm-button" disabled={send.isPending} onClick={() => send.mutate({ from_ride_id: myRide.id, to_ride_id: match.ride.id, message: message.trim() || null })} className="bg-indigo-500 text-white hover:bg-indigo-400">
              {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function Matches() {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const activeRides = (mine.data ?? []).filter((r) => r.status === "active" || r.status === "full");
  const rideId = params.get("ride") ?? activeRides[0]?.id ?? null;
  const ride = activeRides.find((r) => r.id === rideId) ?? (mine.data ?? []).find((r) => r.id === rideId) ?? null;

  const [prefs, setPrefs] = useState<RidePreferences | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    setPrefs(ride ? ride.preferences : null);
    setSelected(null);
    // only when switching rides
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.id]);

  const debounced = useDebounced(prefs, 300);
  const matches = useQuery({
    queryKey: ["matches", ride?.id, debounced],
    queryFn: () =>
      apiGet<Match[]>(
        `/rides/${ride!.id}/matches?dest_radius_m=${debounced!.dest_radius_m}&pickup_radius_m=${debounced!.pickup_radius_m}&max_detour_km=${debounced!.max_detour_km}&time_window_min=${debounced!.time_window_min}`,
      ),
    enabled: !!ride && !!debounced,
    refetchInterval: 30_000,
  });

  const save = useMutation({
    mutationFn: () => apiPatch<Ride>(`/rides/${ride!.id}`, { preferences: prefs }),
    onSuccess: () => {
      toast.success("Search radius saved for this ride");
      qc.invalidateQueries({ queryKey: ["rides"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (mine.isSuccess && activeRides.length === 0 && !ride)
    return (
      <div className="space-y-4" data-testid="matches-page">
        <h1 className="font-heading text-2xl font-extrabold text-white">Matches</h1>
        <EmptyState testId="matches-no-ride" title="Broadcast a ride first" body="Matches are found for your own broadcast — tell us where you're going and when." cta={{ to: "/broadcast", label: "Broadcast a ride" }} />
      </div>
    );

  const sel = matches.data?.find((m) => m.ride.id === selected);
  const dirty = !!ride && !!prefs && JSON.stringify(prefs) !== JSON.stringify(ride.preferences);

  return (
    <div className="space-y-4" data-testid="matches-page">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-white">Matches</h1>
          <p className="text-sm text-slate-400">Travellers heading your way, ranked by route fit.</p>
        </div>
      </div>

      {activeRides.length > 0 && (
        <Select value={rideId ?? ""} onValueChange={(v: string) => setParams({ ride: v })}>
          <SelectTrigger data-testid="matches-ride-select" className="h-12 w-full border-slate-700 bg-slate-900">
            <SelectValue>{() => (ride ? `${ride.pickup.label.split(",")[0]} → ${ride.destination.label.split(",")[0]}` : "Choose a ride")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {activeRides.map((r) => (
              <SelectItem key={r.id} value={r.id} data-testid={`matches-ride-option-${r.id}`}>
                {r.pickup.label.split(",")[0]} → {r.destination.label.split(",")[0]} · {formatDeparture(r.departure_at)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {ride && prefs && (
        <>
          {ride.status === "active" && <ShareRideButton id={ride.id} participation={ride.participation} from={ride.pickup.label} to={ride.destination.label} testId="matches-share" />}
          <MapView
            testId="matches-map"
            className="h-60"
            points={[
              { point: ride.pickup.point, color: "#0EA5E9", label: "Your pickup" },
              { point: ride.destination.point, color: "#10B981", label: "Your destination" },
              ...(sel ? [{ point: sel.ride.pickup.point, color: "#6366F1", label: `${sel.ride.owner_name} pickup` }, { point: sel.ride.destination.point, color: "#6366F1", label: `${sel.ride.owner_name} destination` }] : []),
            ]}
            circles={[
              { center: ride.pickup.point, radius_m: prefs.pickup_radius_m, color: "#0EA5E9" },
              { center: ride.destination.point, radius_m: prefs.dest_radius_m, color: "#10B981" },
            ]}
            lines={[
              { coords: ride.route.geometry, color: "#0EA5E9" },
              ...(sel ? [{ coords: sel.ride.route.geometry, color: "#6366F1", dashed: true }] : []),
            ]}
          />

          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-4">
            <RadiusSelector key={`d-${ride.id}`} id="match-destination" label="Destination search radius" value={prefs.dest_radius_m} onChange={(m) => setPrefs({ ...prefs, dest_radius_m: m })} accent="emerald" />
            <RadiusSelector key={`p-${ride.id}`} id="match-pickup" label="Pickup search radius" value={prefs.pickup_radius_m} onChange={(m) => setPrefs({ ...prefs, pickup_radius_m: m })} accent="sky" />
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-200">Maximum extra detour</p>
              <div className="flex flex-wrap gap-1.5">
                {DETOURS.map((d) => (
                  <button key={d} type="button" data-testid={`match-detour-chip-${d}`} onClick={() => setPrefs({ ...prefs, max_detour_km: d })} className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", prefs.max_detour_km === d ? "border-amber-500 bg-amber-500/15 text-amber-300" : "border-slate-700 text-slate-400")}>
                    {d} km
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-200">Departure flexibility</p>
              <div className="flex flex-wrap gap-1.5">
                {[15, 30, 60, 120, 240, 480].map((w) => (
                  <button key={w} type="button" data-testid={`match-window-chip-${w}`} onClick={() => setPrefs({ ...prefs, time_window_min: w })} className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", prefs.time_window_min === w ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400")}>
                    {w < 60 ? `±${w} min` : `±${w / 60} h`}
                  </button>
                ))}
              </div>
            </div>
            {dirty && (
              <Button data-testid="matches-save-prefs-button" variant="outline" onClick={() => save.mutate()} disabled={save.isPending} className="w-full border-slate-700">
                <Save className="size-4" /> Save these settings for this ride
              </Button>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase">
                {matches.data ? `${matches.data.length} match${matches.data.length === 1 ? "" : "es"}` : "Searching…"}
              </h2>
              {matches.isFetching && <Loader2 className="size-4 animate-spin text-slate-500" />}
            </div>
            {matches.isError && <p className="text-sm text-rose-300">{errorMessage(matches.error, "Could not load matches")}</p>}
            {matches.data && matches.data.length === 0 && (
              <div data-testid="matches-empty" className="rounded-2xl border border-dashed border-slate-700 p-6 text-center">
                <Compass className="mx-auto size-6 text-slate-500" />
                <p className="mt-2 font-heading font-semibold text-white">No matching travellers yet</p>
                <p className="mt-1 text-sm text-slate-400">Widen the destination or pickup radius, or allow more detour. New broadcasts appear here automatically.</p>
              </div>
            )}
            {matches.data?.map((m) => (
              <MatchCard key={m.ride.id} match={m} myRide={{ ...ride, preferences: prefs }} selected={selected === m.ride.id} onSelect={() => setSelected(m.ride.id)} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}
