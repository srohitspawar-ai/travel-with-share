import { Link, useSearchParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import RideCard, { EmptyState, PastRideCard } from "@/components/RideCard";
import { rideState } from "@/components/RideTime";
import RideMenu from "@/components/RideMenu";
import ProfileCard from "@/components/ProfileCard";
import BlockedList from "@/components/BlockedList";
import MyGoods, { splitGoods, useMyGoods } from "@/components/goods/MyGoods";
import { cn } from "@/lib/utils";
import ReviewsButton from "@/components/Reviews";
import DeleteAccountCard from "@/components/DeleteAccountCard";
import ShareRideButton from "@/components/ShareRideButton";
import { apiGet, apiPatch } from "@/lib/api";
import { errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import type { Connection, ReviewList, Ride, RideUpdate } from "@/lib/types";

const HEADING = "font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase";

/** The ride whose vehicle or cab is shared: whoever owns it is the publisher, the other joined. */
function vehicleRideId(c: Connection) {
  return c.vehicle_ride_id ?? (c.to_ride.participation !== "join" ? c.to_ride.id : c.from_ride.id);
}

/** After the ride: a first name, and rating or reporting. No chat. */
function PastPartner({ c, me }: { c: Connection; me?: string }) {
  const rate = c.outcome === "completed" && !c.rated_by.includes(me ?? "");
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3 text-sm">
      <p className="text-slate-300">With <b className="text-white">{c.host_id === me ? c.requester_name : c.host_name}</b></p>
      <Link to={`/requests/${c.id}`} data-testid={`past-ride-open-${c.id}`} className={rate ? "font-semibold text-amber-300" : "text-xs text-slate-400"}>{rate ? "★ Rate" : "Report a problem"}</Link>
    </div>
  );
}

export default function MyRides() {
  const qc = useQueryClient();
  const me = useUser().user?.id;
  const q = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const conns = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 30_000 });
  const reviews = useQuery({ queryKey: ["reviews", "/me/reviews"], queryFn: () => apiGet<ReviewList>("/me/reviews") });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: RideUpdate }) => apiPatch<Ride>(`/rides/${id}`, body),
    onSuccess: () => {
      toast.success("Ride marked completed");
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const rides = q.data ?? [];
  const mine = new Map(rides.map((r) => [r.id, r]));
  const shared = (conns.data ?? []).filter((c) => c.status === "confirmed" || c.status === "accepted");
  // Rides I joined: the vehicle belongs to the other person.
  const joined = shared.filter((c) => !mine.has(vehicleRideId(c)));
  const myPassengerRides = new Set(joined.flatMap((c) => [c.from_ride.id, c.to_ride.id]));
  const published = rides.filter((r) => !r.from_interest && !myPassengerRides.has(r.id));
  const loaded = q.data && conns.data;
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "all";
  const goods = useMyGoods();
  // Opens on what is still going on; finished and cancelled ones are under "Past".
  const past = params.get("when") === "past";
  const show = (next: Record<string, string>) => {
    const all = { type, when: past ? "past" : "active", ...next };
    setParams({ ...(all.type !== "all" && { type: all.type }), ...(all.when === "past" && { when: "past" }) }, { replace: true });
  };
  const shownGoods = splitGoods(goods.trips.data ?? [], goods.parcels.data ?? [], past);
  const noGoods = !!goods.trips.data && !!goods.parcels.data && !shownGoods.trips.length && !shownGoods.parcels.length;
  const showRides = type !== "goods";
  const isDone = (c: Connection) => !!c.outcome || [c.from_ride.id, c.to_ride.id].some((id) => ["completed", "cancelled"].includes(mine.get(id)?.status ?? ""));
  const joinedShown = joined.filter((c) => isDone(c) === past).sort((a, b) => b.created_at.localeCompare(a.created_at)); // last ride first
  const publishedShown = published.filter((r) => (r.status !== "active" && r.status !== "full") === past);
  const noRides = !joinedShown.length && !publishedShown.length;

  return (
    <div className="space-y-4" data-testid="my-rides-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">My rides</h1>
      <div className="flex gap-1.5">
        {[["all", "All"], ["rides", "Rides"], ["goods", "Goods"]].map(([id, label]) => (
          <button key={id} type="button" data-testid={`my-type-${id}`} onClick={() => show({ type: id })} className={cn("min-h-10 rounded-full border px-4 text-sm", type === id ? "border-sky-500 bg-sky-500/15 text-sky-200" : "border-slate-700 text-slate-300")}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1">
        {[["active", "Active"], ["past", "Past"]].map(([id, label]) => (
          <button key={id} type="button" data-testid={`my-when-${id}`} onClick={() => show({ when: id })} className={cn("min-h-10 rounded-lg text-sm font-semibold", (id === "past") === past ? "bg-sky-500 text-white" : "text-slate-400")}>{label}</button>
        ))}
      </div>
      {reviews.data?.average != null && (
        <p className="flex items-center gap-2 text-sm text-slate-300">
          Your rating: <ReviewsButton path="/me/reviews" average={reviews.data.average} count={reviews.data.count} name="you" testId="my-reviews" />
        </p>
      )}
      {(q.isError || conns.isError) && <p className="text-sm text-rose-300">Could not load your rides.</p>}
      {loaded && noRides && (type === "rides" || (type === "all" && noGoods)) && <EmptyState testId="my-rides-empty" title={past ? "Nothing in the past yet" : "No active rides"} body="Publish a ride, or find one and join it." cta={{ to: "/", label: "Find a ride" }} />}

      {showRides && loaded && joinedShown.length > 0 && (
        <section className="space-y-3" data-testid="joined-rides">
          <h2 className={HEADING}>Rides I joined</h2>
          {joinedShown.map((c) => {
            const iAmHost = c.host_id === me;
            const owner = iAmHost ? c.requester_name : c.host_name;
            const ride = vehicleRideId(c) === c.to_ride.id ? c.to_ride : c.from_ride;
            if (past) {
              const own = iAmHost ? c.to_ride : c.from_ride;
              const myRide = mine.get(own.id);
              return (
                <PastRideCard key={c.id} testId={`joined-ride-${c.id}`} pickup={own.pickup_label} destination={own.destination_label} when={own.departure_at} status={c.outcome ?? "completed"} menu={myRide && <RideMenu ride={myRide} />}>
                  <PastPartner c={c} me={me} />
                </PastRideCard>
              );
            }
            return (
              <div key={c.id} data-testid={`joined-ride-${c.id}`} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-heading font-bold text-white">{owner}'s ride</p>
                  <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs text-emerald-200">{c.status === "confirmed" ? "Confirmed" : "Accepted"}</span>
                </div>
                <p className="text-sm text-slate-300">{ride.pickup_label.split(",")[0]} → {ride.destination_label.split(",")[0]} · {formatDeparture(ride.departure_at)}</p>
                {rideState(c) && <p data-testid={`joined-ride-now-${c.id}`} className="text-sm font-semibold text-emerald-300">{rideState(c)!.text}</p>}
                {c.seat_price != null && <p className="text-sm text-slate-300">You pay <b className="font-heading text-xl text-emerald-300">{formatMoney(c.seat_price * c.party_size, c.currency)}</b></p>}
                <Link to={`/requests/${c.id}`} data-testid={`joined-ride-open-${c.id}`} className="flex h-11 items-center justify-center rounded-lg bg-sky-500 text-sm font-semibold text-white hover:bg-sky-400">Open ride and chat</Link>
              </div>
            );
          })}
        </section>
      )}

      {showRides && loaded && publishedShown.length > 0 && (
        <section className="space-y-3" data-testid="published-rides">
          <h2 className={HEADING}>Rides I published</h2>
          {publishedShown.map((r) => {
            const riders = shared.filter((c) => vehicleRideId(c) === r.id);
            if (r.status === "completed" || r.status === "cancelled")
              return (
                <PastRideCard key={r.id} testId={`my-ride-${r.id}`} pickup={r.pickup.label} destination={r.destination.label} when={r.departure_at} status={r.status} menu={<RideMenu ride={r} />}>
                  {riders.map((c) => <PastPartner key={c.id} c={c} me={me} />)}
                </PastRideCard>
              );
            return (
              <RideCard
                key={r.id}
                ride={r}
                testId={`my-ride-${r.id}`}
                action={
                  <div className="space-y-2">
                    {riders.length > 0 && <p className="text-sm font-semibold text-white">Who joined</p>}
                    {riders.map((c) => (
                      <Link key={c.id} to={`/requests/${c.id}`} data-testid={`my-ride-rider-${c.id}`} className="flex h-11 items-center justify-between rounded-lg border border-slate-700 px-3 text-sm text-white hover:bg-slate-800">
                        <b>{c.host_id === me ? c.requester_name : c.host_name}</b>
                        <span className="text-sky-300">Open and chat →</span>
                      </Link>
                    ))}
                    {!riders.length && <p className="text-sm text-slate-400">No one has joined yet.</p>}
                    {r.status === "active" && <ShareRideButton id={r.id} participation={r.participation} from={r.pickup.label} to={r.destination.label} testId={`my-ride-share-${r.id}`} />}
                    <div className="flex gap-2">
                      {r.status === "active" && <Link to={`/matches?ride=${r.id}`} data-testid={`my-ride-matches-${r.id}`} className="flex h-10 flex-1 items-center justify-center rounded-lg bg-emerald-500 text-sm font-semibold text-white hover:bg-emerald-400">Matches</Link>}
                      <Button data-testid={`my-ride-complete-${r.id}`} variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: r.id, body: { status: "completed" } })} className="h-10 flex-1 border-slate-700">Completed</Button>
                    </div>
                  </div>
                }
              />
            );
          })}
        </section>
      )}

      {type !== "rides" && <MyGoods past={past} />}
      {type === "goods" && noGoods && <EmptyState testId="my-goods-empty" title={past ? "No past goods" : "No active goods"} body="Send a parcel, or publish your free space." cta={{ to: "/goods", label: "Open Goods" }} />}

      <ProfileCard />
      <BlockedList />
      <DeleteAccountCard />
    </div>
  );
}
