import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Segments } from "@/components/bits";
import MyGoods from "@/components/goods/MyGoods";
import RideCard, { RouteLines } from "@/components/RideCard";
import RideMenu from "@/components/RideMenu";
import { FinishRide } from "@/components/RideParts";
import ShareRideButton from "@/components/ShareRideButton";
import { Btn, Card, Empty, Loading, Pill, Row, Screen, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDeparture, formatMoney, RIDE_TONE, shortPlace } from "@/lib/format";
import { rideState } from "@/lib/rideTime";
import { C } from "@/lib/theme";
import type { Connection, Ride } from "@/lib/types";
import { splitGoods, useMyGoods } from "@/lib/useNow";

/** The ride whose vehicle or cab is shared: whoever owns it is the publisher, the other joined. */
const vehicleRideId = (c: Connection) => c.vehicle_ride_id ?? (c.to_ride.participation !== "join" ? c.to_ride.id : c.from_ride.id);

function PastRide({ id, pickup, destination, when, status, menu, people, me }: { id: string; pickup: string; destination: string; when: string; status: "completed" | "cancelled"; menu?: Ride; people: Connection[]; me: string }) {
  const router = useRouter();
  return (
    <Card testID={`past-ride-${id}`}>
      <Row style={{ alignItems: "flex-start" }}><T v="small" style={{ flex: 1 }}>{formatDeparture(when)}</T><Pill label={status === "completed" ? "Completed" : "Cancelled"} tone={RIDE_TONE[status]} />{menu ? <RideMenu ride={menu} /> : null}</Row>
      <RouteLines pickup={pickup} destination={destination} />
      {people.map((c) => {
        const rate = c.outcome === "completed" && !c.rated_by.includes(me);
        return <Row key={c.id} style={{ justifyContent: "space-between" }}><T v="small" style={{ flex: 1 }}>{`With ${c.host_id === me ? c.requester_name : c.host_name}`}</T><Btn testID={`past-ride-open-${c.id}`} variant={rate ? "amber" : "outline"} label={rate ? "Rate" : "Report a problem"} onPress={() => router.push(`/requests/${c.id}` as Href)} /></Row>;
      })}
    </Card>
  );
}

export default function MyRides() {
  const me = useMe();
  const router = useRouter();
  const params = useLocalSearchParams<{ type?: string; when?: string }>();
  const type = params.type === "goods" || params.type === "rides" ? params.type : "all";
  const past = params.when === "past";
  const q = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const conns = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 30_000 });
  const goods = useMyGoods();
  const rides = q.data ?? [];
  const mine = new Map(rides.map((r) => [r.id, r]));
  const shared = (conns.data ?? []).filter((c) => c.status === "confirmed" || c.status === "accepted");
  // Rides I joined: the vehicle belongs to the other person.
  const joined = shared.filter((c) => !mine.has(vehicleRideId(c)));
  const passenger = new Set(joined.flatMap((c) => [c.from_ride.id, c.to_ride.id]));
  const isDone = (c: Connection) => !!c.outcome || [c.from_ride.id, c.to_ride.id].some((id) => ["completed", "cancelled"].includes(mine.get(id)?.status ?? ""));
  const joinedShown = joined.filter((c) => isDone(c) === past).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const published = rides.filter((r) => !r.from_interest && !passenger.has(r.id) && (r.status !== "active" && r.status !== "full") === past);
  const loaded = !!q.data && !!conns.data;
  const g = splitGoods(goods.trips.data ?? [], goods.parcels.data ?? [], past);
  const noGoods = !!goods.trips.data && !!goods.parcels.data && !g.trips.length && !g.parcels.length;
  const noRides = loaded && !joinedShown.length && !published.length;
  const refetch = () => { void q.refetch(); void conns.refetch(); void goods.trips.refetch(); void goods.parcels.refetch(); };
  return (
    <Screen testID="my-rides-screen" onRefresh={refetch}>
      <T v="h1">My rides</T>
      <Segments id="my-type" value={type} onChange={(t) => router.setParams({ type: t })} options={[["all", "All"], ["rides", "Rides"], ["goods", "Goods"]]} />
      <Segments id="my-when" value={past ? "past" : "active"} onChange={(w) => router.setParams({ when: w })} options={[["active", "Active"], ["past", "Past"]]} />
      {q.isError || conns.isError ? <T v="small" color={C.roseText}>Could not load your rides.</T> : !loaded ? <Loading /> : null}
      {type !== "goods" && joinedShown.length ? (
        <View style={{ gap: 10 }} testID="joined-rides">
          <T v="h2">Rides I joined</T>
          {joinedShown.map((c) => {
            const host = c.host_id === me, own = host ? c.to_ride : c.from_ride;
            if (past) return <PastRide key={c.id} id={c.id} pickup={own.pickup_label} destination={own.destination_label} when={own.departure_at} status={c.outcome ?? "completed"} menu={mine.get(own.id)} people={[c]} me={me} />;
            const ride = vehicleRideId(c) === c.to_ride.id ? c.to_ride : c.from_ride;
            return (
              <Card key={c.id} testID={`joined-ride-${c.id}`}>
                <T v="h3">{`${host ? c.requester_name : c.host_name}'s ride`}</T>
                <T v="small">{`${shortPlace(ride.pickup_label)} → ${shortPlace(ride.destination_label)}, ${formatDeparture(ride.departure_at)}`}</T>
                {rideState(c) ? <T v="small" color={C.emeraldText}>{rideState(c)!.text}</T> : null}
                {c.seat_price != null ? <T v="h2" color={C.emeraldText}>{`You pay ${formatMoney(c.seat_price * c.party_size, c.currency)}`}</T> : null}
                <Btn testID={`joined-ride-open-${c.id}`} label="Open ride and chat" onPress={() => router.push(`/requests/${c.id}` as Href)} />
              </Card>
            );
          })}
        </View>
      ) : null}
      {type !== "goods" && loaded && published.length ? (
        <View style={{ gap: 10 }} testID="published-rides">
          <T v="h2">Rides I published</T>
          {published.map((r) => {
            const riders = shared.filter((c) => vehicleRideId(c) === r.id);
            if (r.status === "completed" || r.status === "cancelled") return <PastRide key={r.id} id={r.id} pickup={r.pickup.label} destination={r.destination.label} when={r.departure_at} status={r.status} menu={r} people={riders} me={me} />;
            return (
              <RideCard key={r.id} ride={r} testID={`my-ride-${r.id}`} action={
                <View style={{ gap: 8 }}>
                  <T v="h3">{riders.length ? "Who joined" : "No one has joined yet."}</T>
                  {riders.map((c) => <Btn key={c.id} testID={`my-ride-rider-${c.id}`} variant="outline" icon="message-circle" label={`${c.host_id === me ? c.requester_name : c.host_name}: open and chat`} onPress={() => router.push(`/requests/${c.id}` as Href)} />)}
                  {r.status === "active" ? <><ShareRideButton id={r.id} participation={r.participation} from={r.pickup.label} to={r.destination.label} testID={`my-ride-share-${r.id}`} /><Btn testID={`my-ride-matches-${r.id}`} label="Matches" variant="outline" onPress={() => router.push(`/matches?ride=${r.id}` as Href)} /></> : null}
                  {new Date(r.departure_at) <= new Date() ? <FinishRide rideId={r.id} testID={`my-ride-complete-${r.id}`} /> : null}
                </View>} />
            );
          })}
        </View>
      ) : null}
      {type !== "rides" ? <MyGoods past={past} /> : null}
      {(type === "rides" && noRides) || (type === "all" && noRides && noGoods) ? <Empty testID="my-rides-empty" title={past ? "Nothing in the past yet" : "No active rides"} body="Publish a ride, or find one and join it." cta={{ label: "Find a ride", href: "/find" }} /> : null}
      {type === "goods" && noGoods ? <Empty testID="my-goods-empty" title={past ? "No past goods" : "No active goods"} body="Send a parcel, or publish your free space." cta={{ label: "Open Goods", href: "/goods" }} /> : null}
    </Screen>
  );
}
