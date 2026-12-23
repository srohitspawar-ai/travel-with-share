import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Handshake, Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import FareCalculatorForm, { defaultFareInput, FareLiveResult, FareResultView, useFareResult } from "@/components/FareCalculator";
import { CONN_STATUS_STYLE, ParticipationBadge, RouteLines, StatusPill } from "@/components/RideCard";
import PlacePicker from "@/components/PlacePicker";
import { Input } from "@/components/ui/input";
import { useConnectionAction } from "@/pages/Requests";
import ChatPanel from "@/components/ChatPanel";
import LiveTrack from "@/components/LiveTrack";
import ContactPanel from "@/components/ContactPanel";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CAB_PROVIDERS, CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney, MODE_LABELS } from "@/lib/format";
import type { CoRider, Connection, FareInput, Place, Ride, RideMode } from "@/lib/types";

type Side = "host" | "requester";

/** Mirrors backend _resolve_booker: whose vehicle / booking carries the journey. */
export function vehicleSide(c: Connection, choice: Side): Side {
  const h = c.to_ride.participation, r = c.from_ride.participation;
  if (h === "booked" || h === "own_car" || r === "join") return "host";
  if (r === "booked" || r === "own_car" || h === "join") return "requester";
  return choice;
}

function initialFare(c: Connection, coRiders: CoRider[], side: Side): FareInput {
  const v = side === "host" ? c.to_ride : c.from_ride;
  const p = side === "host" ? c.from_ride : c.to_ride;
  const planned = v.participation === "will_book";
  return {
    mode: v.participation === "own_car" ? "own_car" : v.mode === "none" ? "other" : v.mode,
    currency: c.currency,
    trip_distance_km: v.route_km,
    booked_fare: v.participation === "own_car" ? null : (planned ? v.estimated_fare : v.booked_fare) ?? 0,
    fuel_cost_per_km: v.participation === "own_car" ? v.fuel_cost_per_km ?? 8 : null,
    tolls: 0,
    waiting_minutes: 0,
    waiting_rate_per_min: 2,
    extra_distance_km: 0,
    extra_rate_per_km: 10,
    split_method: "equal",
    fare_is_estimate: planned,
    passengers: [
      { name: v.owner_name, distance_km: v.route_km, pays_detour: false, pays_waiting: false },
      // Group split: travellers already confirmed on this vehicle share the cost too.
      ...coRiders.map((r) => ({ name: r.name, distance_km: r.distance_km, pays_detour: false, pays_waiting: false })),
      // One share per person joining.
      ...Array.from({ length: p.participation === "join" ? Math.max(1, p.seats_total) : 1 }, (_, i) => ({ name: i ? `${p.owner_name} +${i}` : p.owner_name, distance_km: Math.min(p.route_km, v.route_km), pays_detour: true, pays_waiting: false })),
    ].slice(0, 7),
  };
}

function RatePanel({ c, me, other }: { c: Connection; me: string; other: string }) {
  const qc = useQueryClient();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const rate = useMutation({
    mutationFn: () => apiPost<Connection>(`/connections/${c.id}/rating`, { stars, comment: comment.trim() || null }),
    onSuccess: (u) => {
      qc.setQueryData(["connection", c.id], u);
      toast.success(`Thanks — you rated ${other} ${stars}★`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not save your rating")),
  });
  if (c.rated_by.includes(me)) return <p data-testid="rating-done" className="text-center text-xs text-slate-400">You rated {other}. Thanks for helping travellers choose trusted matches.</p>;
  return (
    <section data-testid="rating-panel" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
      <h2 className="font-heading font-bold text-white">How was travelling with {other}?</h2>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" data-testid={`rating-star-${n}`} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setStars(n)} className="p-1">
            <Star className={cn("size-8 transition-colors", n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-600")} />
          </button>
        ))}
      </div>
      <Input data-testid="rating-comment-input" value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} placeholder="Optional: punctual, friendly, clean cab…" className="h-10 border-slate-700 bg-slate-900" />
      <Button data-testid="rating-submit-button" disabled={!stars || rate.isPending} onClick={() => rate.mutate()} className="w-full bg-amber-500 text-slate-950 hover:bg-amber-400">Submit rating</Button>
    </section>
  );
}

const STEPS = ["Interested", "Accepted", "Pickup", "Completed"];

export default function RequestDetail() {
  const { id = "" } = useParams();
  const { user } = useUser();
  const me = user?.id ?? "";
  const qc = useQueryClient();
  const act = useConnectionAction();
  const q = useQuery({ queryKey: ["connection", id], queryFn: () => apiGet<Connection>(`/connections/${id}`), refetchInterval: 15_000 });
  // Either traveller marking their ride "Completed" finishes the shared journey.
  const rideIds = q.data?.status === "confirmed" ? [q.data.to_ride.id, q.data.from_ride.id] : [];
  const rideStates = useQueries({ queries: rideIds.map((rideId) => ({ queryKey: ["rides", rideId], queryFn: () => apiGet<Ride>(`/rides/${rideId}`), refetchInterval: 30_000 })) });
  const completed = rideStates.some((r) => r.data?.status === "completed");
  const c = q.data;
  const co = useQuery({
    queryKey: ["co-riders", id],
    queryFn: () => apiGet<CoRider[]>(`/connections/${id}/co-riders`),
    enabled: !!c && c.status === "accepted",
  });

  const [editing, setEditing] = useState<"place" | "fare" | null>(null);
  const [newPlace, setNewPlace] = useState<Place | null>(null);
  const [newFare, setNewFare] = useState(false);
  const [bookerChoice, setBookerChoice] = useState<Side>("host");
  const [fare, setFare] = useState<FareInput | null>(null);
  const calc = useFareResult(fare ?? defaultFareInput());
  useEffect(() => {
    if (!c || fare) return;
    if (c.fare_proposal) return setFare(c.fare_proposal.input);
    if (c.status !== "accepted" || co.isSuccess || co.isError) setFare(initialFare(c, co.data ?? [], vehicleSide(c, bookerChoice)));
  }, [c, fare, co.isSuccess, co.isError, co.data, bookerChoice]);

  const refresh = (updated: Connection) => {
    qc.setQueryData(["connection", id], updated);
    qc.invalidateQueries({ queryKey: ["connections"] });
    qc.invalidateQueries({ queryKey: ["rides"] });
  };
  // One button: sends whatever is new, agrees to whatever the other traveller sent.
  const submit = useMutation({
    mutationFn: async () => {
      let u = c!;
      const place = newPlace ?? u.pickup_point ?? u.to_ride.pickup_point;
      if (newPlace || !u.pickup_point) u = await apiPost<Connection>(`/connections/${id}/pickup`, { place });
      else if (!u.pickup_agreed_by.includes(me)) u = await apiPost<Connection>(`/connections/${id}/pickup/agree`);
      if (u.status !== "accepted") return u;
      const booker = u.booker_id ? (u.booker_id === u.host_id ? "host" : "requester") : bookerChoice;
      if (newFare || !u.fare_proposal) return apiPost<Connection>(`/connections/${id}/fare`, { input: fare, booker });
      return u.fare_agreed_by.includes(me) ? u : apiPost<Connection>(`/connections/${id}/fare/agree`);
    },
    onSuccess: (u) => {
      refresh(u);
      setNewPlace(null);
      setNewFare(false);
      setEditing(null);
      toast.success(u.status === "confirmed" ? "Ride confirmed! Seat reserved." : "Sent");
    },
    onError: (e) => {
      qc.invalidateQueries({ queryKey: ["connection", id] });
      toast.error(errorMessage(e, "Could not send the ride plan"));
    },
  });
  const [bookedProvider, setBookedProvider] = useState<RideMode>("uber");
  const [bookedFare, setBookedFare] = useState("");
  const markBooked = useMutation({
    mutationFn: () => apiPost<Ride>(`/rides/${c!.vehicle_ride_id}/booked`, { mode: bookedProvider, booked_fare: Number(bookedFare) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["connection", id] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      toast.success("Cab marked as booked — your co-traveller has been told");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not mark the cab as booked")),
  });

  if (q.isError)
    return (
      <div className="space-y-3" data-testid="request-detail-page">
        <Link to="/requests" className="inline-flex items-center gap-1 text-sm text-slate-400"><ArrowLeft className="size-4" /> Requests</Link>
        <p data-testid="request-detail-error" className="text-sm text-rose-300">{errorMessage(q.error, "Request not found")}</p>
      </div>
    );
  if (!c || !fare) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;

  const isHost = c.host_id === me;
  const other = isHost ? c.requester_name : c.host_name;
  const step = completed ? 3 : c.status === "confirmed" ? 2 : c.status === "accepted" ? (c.fare_proposal || c.pickup_point ? 2 : 1) : 0;
  const side = c.booker_id ? (c.booker_id === c.host_id ? "host" : "requester") : vehicleSide(c, bookerChoice);
  const vehicleRide = side === "host" ? c.to_ride : c.from_ride;
  const bookerName = vehicleRide.owner_name;
  const bothPlanning = c.to_ride.participation === "will_book" && c.from_ride.participation === "will_book";
  const iAmBooker = (side === "host" ? c.host_id : c.requester_id) === me;
  const pickupAgreed = c.pickup_agreed_by.includes(me);
  const bookingState =
    vehicleRide.participation === "will_book"
      ? `Cab not booked yet — ${iAmBooker ? "you" : bookerName} will book`
      : vehicleRide.participation === "booked"
        ? `${MODE_LABELS[vehicleRide.mode]} booked by ${iAmBooker ? "you" : bookerName}`
        : vehicleRide.participation === "own_car"
          ? `${iAmBooker ? "You drive" : `${bookerName} drives`} (own car)`
          : "";
  const myRide = isHost ? c.to_ride : c.from_ride;
  const theirRide = isHost ? c.from_ride : c.to_ride;
  const sameRoute = myRide.pickup_label === theirRide.pickup_label && myRide.destination_label === theirRide.destination_label;
  const people = [{ name: "You", ride: myRide }, { name: other, ride: theirRide }];
  // One button when both start from the same place, instead of two identical ones.
  const samePickup = !!myRide.pickup_point && myRide.pickup_point.label === theirRide.pickup_point?.label;
  const pickupChoices = (samePickup ? [c.to_ride] : [c.to_ride, c.from_ride])
    .filter((r) => r.pickup_point)
    .map((r) => ({
      id: r.id === c.to_ride.id ? "host" : "requester",
      place: r.pickup_point!,
      text: `${samePickup ? "Meet at" : r.id === myRide.id ? "My pickup:" : `${other}'s pickup:`} ${r.pickup_point!.label.split(",")[0]}`,
    }));
  const proposal = c.fare_proposal;
  const place = newPlace ?? c.pickup_point ?? c.to_ride.pickup_point;
  const iAgreed = c.fare_agreed_by.includes(me);
  const sendPlace = !!newPlace || !c.pickup_point;
  const sendFare = newFare || !proposal;
  const sending = !!newPlace || newFare || (!c.pickup_point && !proposal);
  const waiting = !sendPlace && !sendFare && pickupAgreed && iAgreed;
  const result = sendFare ? calc.data : proposal!.result;
  const fareMissing = sendFare && fare.booked_fare === 0;
  const blocked = !place || fareMissing || (sendFare && (calc.stale || calc.isError));
  const planLabel = sending || sendPlace || sendFare ? `Send ${newPlace || newFare ? "change" : "plan"} to ${other}` : "Confirm ride";

  return (
    <div className="space-y-4" data-testid="request-detail-page">
      <Link to="/requests" data-testid="request-detail-back" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="size-4" /> Requests</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-white">Sharing with {other}</h1>
          <p className="text-sm text-slate-400">{formatDeparture(c.to_ride.departure_at)} · {isHost ? "your broadcast" : `${c.host_name}'s broadcast`}</p>
          {bookingState && <p data-testid="request-booking-state" className={cn("mt-1 text-xs font-semibold", vehicleRide.participation === "will_book" ? "text-amber-300" : "text-sky-300")}>{bookingState}</p>}
        </div>
        <StatusPill testId="request-detail-status" className={CONN_STATUS_STYLE[c.status]}>{CONNECTION_STATUS_LABELS[c.status]}</StatusPill>
      </div>

      {c.status !== "declined" && c.status !== "cancelled" && (
        <ol className="grid grid-cols-4 gap-1" data-testid="request-progress">
          {STEPS.map((s, i) => (
            <li key={s} className="space-y-1">
              <div className={cn("h-1.5 rounded-full", i <= step ? "bg-emerald-500" : "bg-slate-800")} />
              <p className={cn("text-[10px]", i <= step ? "text-emerald-300" : "text-slate-500")}>{s}</p>
            </li>
          ))}
        </ol>
      )}

      {sameRoute ? (
        <div data-testid="request-route" className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <p className="text-sm font-semibold text-white">You are both going the same way</p>
          <RouteLines pickup={myRide.pickup_label} destination={myRide.destination_label} />
          <ul className="space-y-2 border-t border-slate-800 pt-3">
            {people.map(({ name, ride }) => (
              <li key={ride.id} className="flex items-center justify-between gap-2 text-sm text-slate-200">
                {name} <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div data-testid="request-route" className="grid gap-3 sm:grid-cols-2">
          {people.map(({ name, ride }) => (
            <div key={ride.id} className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
              <p className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold text-white">{name === "You" ? "Your route" : `${name}'s route`} <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} /></p>
              <RouteLines pickup={ride.pickup_label} destination={ride.destination_label} />
            </div>
          ))}
        </div>
      )}

      {c.status === "pending" && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          {isHost ? (
            <div className="space-y-3">
              <p>{c.requester_name} wants to share your ride. Accept to plan the ride together.</p>
              <div className="flex gap-2">
                <Button data-testid="request-detail-accept" onClick={() => act.mutate({ id: c.id, action: "accept" })} disabled={act.isPending} className="flex-1 bg-emerald-500 text-white hover:bg-emerald-400">Accept</Button>
                <Button data-testid="request-detail-decline" variant="outline" onClick={() => act.mutate({ id: c.id, action: "decline" })} disabled={act.isPending} className="flex-1 border-slate-700">Decline</Button>
              </div>
            </div>
          ) : (
            <p>Waiting for {c.host_name} to accept your request.</p>
          )}
        </div>
      )}

      {c.status === "confirmed" && proposal && (
        <div data-testid="request-confirmed-panel" className="space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <p className="flex items-center gap-2 font-heading font-bold text-emerald-300"><CheckCircle2 className="size-5" /> Shared journey confirmed — {proposal.input.fare_is_estimate ? "estimated" : "agreed"} fare {formatMoney(proposal.result.total, c.currency)}</p>
          {proposal.auto_updated && proposal.previous_total != null && (
            <p data-testid="fare-auto-updated-note" className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs text-sky-200">
              Shares recalculated with the real booked fare: estimate {formatMoney(proposal.previous_total, c.currency)} → booked {formatMoney(proposal.result.total, c.currency)}.
            </p>
          )}
          {c.pickup_point && <p data-testid="confirmed-pickup" className="text-sm text-slate-200">Meet at: <b>{c.pickup_point.label}</b></p>}
          {vehicleRide.participation === "will_book" && (
            <div data-testid="mark-booked-panel" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
              <p>{iAmBooker ? "Book the cab in your Ola / Uber / Rapido app, then enter the real booking here." : `${bookerName} still needs to book the cab — you'll get an alert when it's booked.`}</p>
              {iAmBooker && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {CAB_PROVIDERS.map((m) => (
                      <button key={m} type="button" data-testid={`mark-booked-provider-${m}`} onClick={() => setBookedProvider(m)} className={cn("min-h-9 rounded-full border px-3 text-xs", bookedProvider === m ? "border-sky-500 bg-sky-500/15 text-sky-200" : "border-slate-700 text-slate-300")}>{MODE_LABELS[m]}</button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input data-testid="mark-booked-fare-input" type="number" min={0} inputMode="decimal" value={bookedFare} onChange={(e) => setBookedFare(e.target.value)} placeholder="Booked fare (₹)" className="h-10 border-slate-700 bg-slate-900 font-mono" />
                    <Button data-testid="mark-booked-button" disabled={markBooked.isPending || !(Number(bookedFare) > 0)} onClick={() => markBooked.mutate()} className="h-10 bg-sky-500 text-white hover:bg-sky-400">I've booked it</Button>
                  </div>
                </>
              )}
            </div>
          )}
          <FareResultView result={proposal.result} testId="confirmed-fare" />
        </div>
      )}

      {c.status === "confirmed" && <RatePanel c={c} me={me} other={other} />}

      {c.status === "accepted" && (
        <section data-testid="ride-plan" className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <h2 className="font-heading text-lg font-bold text-white">Ride plan</h2>

          <div className="space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">Meet at</p>
                <p data-testid="plan-place" className="text-sm text-slate-100">{place?.label ?? "Choose a meeting place"}</p>
              </div>
              <button type="button" data-testid="plan-change-place" onClick={() => setEditing(editing === "place" ? null : "place")} className="min-h-9 shrink-0 text-sm font-semibold text-sky-300">{editing === "place" ? "Close" : "Change"}</button>
            </div>
            {editing === "place" && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {pickupChoices.map((p) => (
                    <button key={p.id} type="button" data-testid={`pickup-suggest-${p.id}`} onClick={() => { setNewPlace(p.place); setEditing(null); }} className="min-h-10 rounded-full border border-slate-700 px-4 text-left text-sm text-slate-200 hover:border-sky-500">
                      {p.text}
                    </button>
                  ))}
                </div>
                <PlacePicker id="pickup" title="Or search another place" showNearby={false} accent="#0EA5E9" value={null} onChange={(p) => { if (p) { setNewPlace(p); setEditing(null); } }} pickingOnMap={false} onPickOnMap={() => toast.info("Search a gate, pillar or landmark instead")} near={c.to_ride.pickup_point?.point} />
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">{(sendFare ? fare.fare_is_estimate : proposal!.input.fare_is_estimate) ? "Estimated total fare" : "Total fare"}</p>
                <p data-testid="plan-total" className="font-heading text-2xl font-bold text-white">{fareMissing ? "Not set" : result ? formatMoney(result.total, c.currency) : "…"}</p>
              </div>
              <button type="button" data-testid="plan-change-fare" onClick={() => { if (editing === "fare") return setEditing(null); if (!newFare && proposal) setFare(proposal.input); setEditing("fare"); }} className="min-h-9 shrink-0 text-sm font-semibold text-sky-300">{editing === "fare" ? "Done" : "Change"}</button>
            </div>
            {!fareMissing && result?.shares.map((sh, i) => (
              <p key={i} className="flex justify-between text-sm text-slate-300"><span>{sh.name === myRide.owner_name ? "You pay" : `${sh.name} pays`}</span><span className="font-mono">{formatMoney(sh.total, c.currency)}</span></p>
            ))}
            {editing === "fare" && (
              <div data-testid="fare-proposal-form" className="space-y-4 pt-2">
                {(co.data?.length ?? 0) > 0 && (
                  <p data-testid="fare-group-note" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
                    Group split: {co.data!.map((r) => r.name).join(", ")} already confirmed on this ride, so the fare is shared between {fare.passengers.length} travellers.
                  </p>
                )}
                <FareCalculatorForm value={fare} onChange={(f) => { setFare(f); setNewFare(true); }} lockMode />
                <FareLiveResult input={fare} />
              </div>
            )}
          </div>

          {bothPlanning && !proposal && (
            <div data-testid="booker-panel" className="space-y-2 border-t border-slate-800 pt-3">
              <p className="text-xs text-slate-400">Who will book the cab?</p>
              <div className="grid grid-cols-2 gap-2">
                {(["host", "requester"] as const).map((sd) => (
                  <button key={sd} type="button" data-testid={`booker-choice-${sd}`} onClick={() => { setBookerChoice(sd); setFare(initialFare(c, co.data ?? [], sd)); }} className={cn("min-h-11 rounded-xl border text-sm", bookerChoice === sd ? "border-amber-500 bg-amber-500/15 text-amber-100" : "border-slate-700 text-slate-300")}>
                    {(sd === "host" ? c.host_id : c.requester_id) === me ? "I'll book" : `${sd === "host" ? c.host_name : c.requester_name} books`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {waiting ? (
            <p data-testid="plan-waiting" className="rounded-xl bg-slate-900 p-3 text-center text-sm text-slate-300">Sent. Waiting for {other} to tap Confirm.</p>
          ) : (
            <Button data-testid="plan-submit" onClick={() => submit.mutate()} disabled={submit.isPending || blocked} className="h-12 w-full rounded-xl bg-emerald-500 text-base font-semibold text-white hover:bg-emerald-400">
              {submit.isPending ? <Loader2 className="size-5 animate-spin" /> : <Handshake className="size-5" />} {planLabel}
            </Button>
          )}
        </section>
      )}

      {(c.status === "accepted" || c.status === "confirmed") && <LiveTrack connectionId={c.id} otherName={other} />}

      {(c.status === "accepted" || c.status === "confirmed") && <ContactPanel connectionId={c.id} otherName={other} />}
      {(c.status === "accepted" || c.status === "confirmed") && <ChatPanel connectionId={c.id} me={me} otherName={other} />}

      {!completed && (c.status === "pending" || c.status === "accepted" || c.status === "confirmed") && (
        <Button data-testid="request-detail-cancel" variant="ghost" onClick={() => act.mutate({ id: c.id, action: "cancel" })} disabled={act.isPending} className="w-full text-rose-300 hover:text-rose-200">
          {c.status === "confirmed" ? "Cancel this shared ride" : "Cancel request"}
        </Button>
      )}
    </div>
  );
}
