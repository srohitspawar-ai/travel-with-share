import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Handshake, Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONN_STATUS_STYLE, ParticipationBadge, PastRideCard, RouteLines, StatusPill } from "@/components/RideCard";
import { Input } from "@/components/ui/input";
import { useConnectionAction } from "@/pages/Requests";
import Chat, { ChatCard } from "@/components/Chat";
import RideTime from "@/components/RideTime";
import Passengers, { type RidePerson } from "@/components/Passengers";
import PartnerCard from "@/components/PartnerCard";
import ReportBlock from "@/components/ReportBlock";
import { apiGet, apiPost } from "@/lib/api";
import { RIDE_QUICK } from "@/lib/chatText";
import { useMyId } from "@/lib/useMyId";
import { cn } from "@/lib/utils";
import { CAB_PROVIDERS, CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney, MODE_LABELS } from "@/lib/format";
import type { Connection, Ride, RideMode, RidePassenger } from "@/lib/types";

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
      <div className="flex flex-wrap gap-1.5">
        {["Safe driving", "On time", "Friendly", "Clean vehicle"].map((tag) => (
          <button key={tag} type="button" data-testid={`rating-tag-${tag}`} onClick={() => setComment((v) => (v.includes(tag) ? v : [v.trim(), tag].filter(Boolean).join(", ")))} className="min-h-9 rounded-full border border-slate-700 px-3 text-xs text-slate-200 hover:border-amber-500">
            + {tag}
          </button>
        ))}
      </div>
      <Input data-testid="rating-comment-input" value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment (optional)" className="h-10 border-slate-700 bg-slate-900" />
      <Button data-testid="rating-submit-button" disabled={!stars || rate.isPending} onClick={() => rate.mutate()} className="w-full bg-amber-500 text-slate-950 hover:bg-amber-400">Submit rating</Button>
    </section>
  );
}

const STEPS = ["Interested", "Accepted", "Completed"];

export default function RequestDetail() {
  const { id = "" } = useParams();
  const me = useMyId();
  const chatting = useSearchParams()[0].get("chat") === "1";
  const qc = useQueryClient();
  const act = useConnectionAction();
  const q = useQuery({ queryKey: ["connection", id], queryFn: () => apiGet<Connection>(`/connections/${id}`), refetchInterval: 15_000 });
  const c = q.data;
  const riders = useQuery({
    queryKey: ["connection", id, "co-riders"], queryFn: () => apiGet<RidePassenger[]>(`/connections/${id}/co-riders`),
    enabled: !!c && !c.outcome, refetchInterval: 30_000,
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
  if (!c) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;

  const isHost = c.host_id === me;
  const other = isHost ? c.requester_name : c.host_name;
  const confirmed = c.status === "confirmed";

  // Once the ride is over the two are strangers again: the route, how it ended and a first name. No chat.
  if (c.outcome) {
    const own = isHost ? c.to_ride : c.from_ride;
    return (
      <div className="space-y-4" data-testid="request-detail-page">
        <Link to="/my-rides?when=past" data-testid="request-detail-back" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="size-4" /> My rides</Link>
        <h1 className="font-heading text-2xl font-extrabold text-white">Ride with {other}</h1>
        <PastRideCard testId="request-past" pickup={own.pickup_label} destination={own.destination_label} when={own.departure_at} status={c.outcome} />
        {confirmed && c.outcome === "completed" && <RatePanel c={c} me={me} other={other} />}
        <p className="text-center text-xs text-slate-400">This ride is over, so chat is closed.</p>
        <ReportBlock connectionId={c.id} otherName={other} />
      </div>
    );
  }

  const step = confirmed || c.status === "accepted" ? 1 : 0;
  const hostDrives = c.vehicle_ride_id ? c.vehicle_ride_id === c.to_ride.id : c.to_ride.participation !== "join";
  const vehicleRide = hostDrives ? c.to_ride : c.from_ride;
  const passengerRide = hostDrives ? c.from_ride : c.to_ride;
  const iAmOwner = (hostDrives ? c.host_id : c.requester_id) === me;
  const seats = confirmed ? c.party_size : passengerRide.participation === "join" ? passengerRide.seats_total : 1;
  // Driver first, then everyone with a seat, then the person still waiting for a reply.
  const [start, end] = [vehicleRide.pickup_label, vehicleRide.destination_label].map((l) => l.split(",")[0]);
  const seated = Array.isArray(riders.data) ? riders.data : [];
  const onRide: RidePerson[] = [
    { name: iAmOwner ? "You" : other, is_me: iAmOwner, seats: 1, from_place: start, to_place: end, tag: vehicleRide.participation === "own_car" ? "Driver" : "Ride owner" },
    ...seated,
    ...(confirmed ? [] : [{ name: iAmOwner ? other : "You", is_me: !iAmOwner, seats: 1, from_place: "", to_place: "", tag: "Waiting" }]),
  ];
  const price = confirmed ? c.seat_price : vehicleRide.seat_price;
  const myRide = isHost ? c.to_ride : c.from_ride;
  const theirRide = isHost ? c.from_ride : c.to_ride;
  const sameRoute = myRide.pickup_label === theirRide.pickup_label && myRide.destination_label === theirRide.destination_label;
  const people = [{ name: "You", ride: myRide }, { name: other, ride: theirRide }];

  const canChat = confirmed || c.status === "accepted";
  if (chatting && canChat)
    return <Chat path={`/connections/${c.id}`} page={`/requests/${c.id}`} name={other} about={`${theirRide.pickup_label.split(",")[0]} → ${theirRide.destination_label.split(",")[0]}, ${formatDeparture(c.to_ride.departure_at)}`} isMine={(id) => id !== (isHost ? c.requester_id : c.host_id)} quick={RIDE_QUICK} empty="Say hello. Decide the pickup place and time." />;

  const money = price != null && (
    <div data-testid="request-price">
      <p className="text-xs text-slate-400">{iAmOwner ? `${other} pays you` : "You pay"}</p>
      <p className="font-heading text-3xl font-bold text-white">{formatMoney(price * seats, c.currency)}</p>
      <p className="text-xs text-slate-400">{formatMoney(price, c.currency)} per seat × {seats}</p>
    </div>
  );

  return (
    <div className="space-y-4" data-testid="request-detail-page">
      <Link to="/requests" data-testid="request-detail-back" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="size-4" /> Requests</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-white">Sharing with {other}</h1>
          <p className="text-sm text-slate-400">{formatDeparture(c.to_ride.departure_at)} · {isHost ? "your ride" : `${c.host_name}'s ride`}</p>
        </div>
        <StatusPill testId="request-detail-status" className={CONN_STATUS_STYLE[c.status]}>{CONNECTION_STATUS_LABELS[c.status]}</StatusPill>
      </div>

      {/* Straight after accepting, the two arrange everything themselves: in chat. */}
      {canChat && <ChatCard path={`/connections/${c.id}`} page={`/requests/${c.id}`} name={other} />}

      <ol className="grid grid-cols-3 gap-1" data-testid="request-progress">
        {STEPS.map((s, i) => (
          <li key={s} className="space-y-1">
            <div className={cn("h-1.5 rounded-full", i <= step ? "bg-emerald-500" : "bg-slate-800")} />
            <p className={cn("text-[10px]", i <= step ? "text-emerald-300" : "text-slate-500")}>{s}</p>
          </li>
        ))}
      </ol>

      {(c.status === "pending" || c.status === "accepted") && (
        <div data-testid="request-decision" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <p className="text-sm text-amber-200">
            {isHost ? `${c.requester_name} wants to share this ride. Accept to confirm it.` : `Waiting for ${c.host_name} to accept your request.`}
          </p>
          {money}
          {isHost && (
            <div className="flex gap-2">
              <Button data-testid="request-detail-accept" onClick={() => act.mutate({ id: c.id, action: "accept" })} disabled={act.isPending} className="h-12 flex-1 bg-emerald-500 text-base text-white hover:bg-emerald-400">Accept</Button>
              {c.status === "pending" && <Button data-testid="request-detail-decline" variant="outline" onClick={() => act.mutate({ id: c.id, action: "decline" })} disabled={act.isPending} className="h-12 flex-1 border-slate-700">Decline</Button>}
            </div>
          )}
        </div>
      )}

      {confirmed && (
        <div data-testid="request-confirmed-panel" className="space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <p className="flex items-center gap-2 font-heading font-bold text-emerald-300"><CheckCircle2 className="size-5" /> Ride confirmed</p>
          {money}
          {price == null && c.fare_proposal && <p className="text-sm text-slate-200">Agreed fare {formatMoney(c.fare_proposal.result.total, c.currency)}</p>}
          {price == null && !c.fare_proposal && <p className="text-sm text-slate-300">No price was set on this ride. Agree it in chat.</p>}
          {c.pickup_point && <p data-testid="confirmed-pickup" className="text-sm text-slate-200">Pickup: <b>{c.pickup_point.label}</b></p>}
          {vehicleRide.participation === "will_book" && (
            <div data-testid="mark-booked-panel" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
              <p>{iAmOwner ? "Book the cab in your Ola / Uber / Rapido app, then enter the real booking here." : `${vehicleRide.owner_name} still needs to book the cab — you'll get an alert when it's booked.`}</p>
              {iAmOwner && (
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
        </div>
      )}

      {confirmed && <RideTime c={c} finishId={iAmOwner ? vehicleRide.id : undefined} />}
      {confirmed && <PartnerCard connectionId={c.id} />}
      {riders.isSuccess && <div className="rounded-2xl border border-slate-800 bg-panel p-4"><Passengers people={onRide} title="Who is on this ride" testId="co-passengers" /></div>}

      {sameRoute ? (
        <div data-testid="request-route" className="space-y-3 rounded-2xl border border-slate-800 bg-panel p-4">
          <p className="text-sm font-semibold text-white">You are both going the same way</p>
          <RouteLines pickup={myRide.pickup_label} destination={myRide.destination_label} />
        </div>
      ) : (
        <div data-testid="request-route" className="grid gap-3 sm:grid-cols-2">
          {people.map(({ name, ride }) => (
            <div key={ride.id} className="rounded-2xl border border-slate-800 bg-panel p-4">
              <p className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold text-white">{name === "You" ? "Your route" : `${name}'s route`} <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} /></p>
              <RouteLines pickup={ride.pickup_label} destination={ride.destination_label} />
            </div>
          ))}
        </div>
      )}

      {(c.status === "pending" || c.status === "accepted" || confirmed) && (
        <Button data-testid="request-detail-cancel" variant="ghost" onClick={() => act.mutate({ id: c.id, action: "cancel" })} disabled={act.isPending} className="w-full text-rose-300 hover:text-rose-200">
          {confirmed ? "Cancel this shared ride" : "Cancel request"}
        </Button>
      )}
      <ReportBlock connectionId={c.id} otherName={other} />
    </div>
  );
}
