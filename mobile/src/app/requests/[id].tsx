import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { ask, RateBox } from "@/components/bits";
import Chat, { ChatCard } from "@/components/Chat";
import { ParticipationBadge, RouteLines } from "@/components/RideCard";
import { PartnerCard, Passengers, ReportBlock, RideTime, type RidePerson } from "@/components/RideParts";
import { Btn, Card, Chip, Field, Loading, Notice, Pill, Row, Screen, styles, T } from "@/components/ui";
import { useConnectionAction } from "@/lib/connectionAction";
import { apiGet, apiPost } from "@/lib/api";
import { RIDE_QUICK } from "@/lib/chatText";
import { useMe } from "@/lib/auth";
import { CAB_PROVIDERS, CONN_TONE, CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney, MODE_LABELS, shortPlace } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Connection, Ride, RideMode, RidePassenger } from "@/lib/types";

function RatePanel({ c, me, other }: { c: Connection; me: string; other: string }) {
  const qc = useQueryClient();
  const rate = useMutation({
    mutationFn: (b: { stars: number; comment: string | null }) => apiPost<Connection>(`/connections/${c.id}/rating`, b),
    onSuccess: (u) => { qc.setQueryData(["connection", c.id], u); toast.success("Thanks for your rating"); },
    onError: (e) => toast.error(errorMessage(e, "Could not save your rating")),
  });
  if (c.rated_by.includes(me)) return <T v="small" testID="rating-done" style={{ textAlign: "center" }}>{`You rated ${other}. Thank you.`}</T>;
  return <RateBox title={`How was travelling with ${other}?`} tags={["Safe driving", "On time", "Friendly", "Clean vehicle"]} busy={rate.isPending} onSend={(stars, comment) => rate.mutate({ stars, comment })} />;
}

const STEPS = ["Interested", "Accepted", "Completed"];

export default function RequestDetail() {
  const { id = "", chat } = useLocalSearchParams<{ id: string; chat?: string }>();
  const me = useMe();
  const qc = useQueryClient();
  const act = useConnectionAction();
  const q = useQuery({ queryKey: ["connection", id], queryFn: () => apiGet<Connection>(`/connections/${id}`), refetchInterval: 15_000 });
  const c = q.data;
  const riders = useQuery({ queryKey: ["connection", id, "co-riders"], queryFn: () => apiGet<RidePassenger[]>(`/connections/${id}/co-riders`), enabled: !!c && !c.outcome, refetchInterval: 30_000 });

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

  if (q.isError) return <Screen testID="request-detail-screen"><Notice color={C.rose} testID="request-detail-error">{errorMessage(q.error, "Request not found")}</Notice></Screen>;
  if (!c) return <Screen><Loading testID="request-detail-loading" /></Screen>;

  const isHost = c.host_id === me;
  const other = isHost ? c.requester_name : c.host_name;
  const confirmed = c.status === "confirmed";

  // Once the ride is over: the route, how it ended and a first name. No chat.
  if (c.outcome) {
    const own = isHost ? c.to_ride : c.from_ride;
    return (
      <Screen testID="request-detail-screen">
        <T v="h1">Ride with {other}</T>
        <Card testID="request-past">
          <T v="small">{`${c.outcome === "completed" ? "Completed" : "Cancelled"} · ${formatDeparture(own.departure_at)}`}</T>
          <RouteLines pickup={own.pickup_label} destination={own.destination_label} />
        </Card>
        {confirmed && c.outcome === "completed" ? <RatePanel c={c} me={me} other={other} /> : null}
        <T v="tiny" style={{ textAlign: "center" }}>This ride is over, so chat is closed.</T>
        <ReportBlock connectionId={c.id} otherName={other} />
      </Screen>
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
  const onRide: RidePerson[] = [
    { name: iAmOwner ? "You" : other, is_me: iAmOwner, seats: 1, from_place: start, to_place: end, tag: vehicleRide.participation === "own_car" ? "Driver" : "Ride owner" },
    ...(riders.data ?? []),
    ...(confirmed ? [] : [{ name: iAmOwner ? other : "You", is_me: !iAmOwner, seats: 1, from_place: "", to_place: "", tag: "Waiting" }]),
  ];
  const price = confirmed ? c.seat_price : vehicleRide.seat_price;
  const myRide = isHost ? c.to_ride : c.from_ride;
  const theirRide = isHost ? c.from_ride : c.to_ride;
  const sameRoute = myRide.pickup_label === theirRide.pickup_label && myRide.destination_label === theirRide.destination_label;
  const people = [{ name: "You", ride: myRide }, { name: other, ride: theirRide }];

  const canChat = confirmed || c.status === "accepted";
  if (chat === "1" && canChat)
    return <Chat path={`/connections/${c.id}`} name={other} about={`${shortPlace(theirRide.pickup_label)} → ${shortPlace(theirRide.destination_label)}, ${formatDeparture(c.to_ride.departure_at)}`} otherId={isHost ? c.requester_id : c.host_id} quick={RIDE_QUICK} empty="Say hello. Decide the pickup place and time." />;

  const money = price != null ? (
    <View testID="request-price">
      <T v="tiny">{iAmOwner ? `${other} pays you` : "You pay"}</T>
      <T v="h1">{formatMoney(price * seats, c.currency)}</T>
      <T v="tiny">{`${formatMoney(price, c.currency)} per seat × ${seats}`}</T>
    </View>
  ) : null;

  return (
    <Screen testID="request-detail-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <T v="h1">Sharing with {other}</T>
          <T v="small">{`${formatDeparture(c.to_ride.departure_at)} · ${isHost ? "your ride" : `${c.host_name}'s ride`}`}</T>
        </View>
        <Pill testID="request-detail-status" label={CONNECTION_STATUS_LABELS[c.status]} tone={CONN_TONE[c.status]} />
      </Row>
      {/* Straight after accepting, the two arrange everything themselves: in chat. */}
      {canChat ? <ChatCard path={`/connections/${c.id}`} page={`/requests/${c.id}`} name={other} /> : null}

      {c.status !== "declined" && c.status !== "cancelled" ? (
        <Row gap={4} testID="request-progress">
          {STEPS.map((s, i) => (
            <View key={s} style={{ flex: 1, gap: 4 }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: i <= step ? C.emerald : C.card }} />
              <T v="tiny" color={i <= step ? C.emeraldText : C.dim} style={{ fontSize: 10 }}>{s}</T>
            </View>
          ))}
        </Row>
      ) : null}

      {c.status === "pending" || c.status === "accepted" ? (
        <Card tone={C.amber} testID="request-decision">
          <T v="small" color={C.text}>{isHost ? `${c.requester_name} wants to share this ride. Accept to confirm it.` : `Waiting for ${c.host_name} to accept your request.`}</T>
          {money}
          {isHost ? (
            <Row>
              <Btn testID="request-detail-accept" label="Accept" variant="success" loading={act.isPending} onPress={() => act.mutate({ id: c.id, action: "accept" })} style={{ flex: 1 }} />
              {c.status === "pending" ? <Btn testID="request-detail-decline" label="Decline" variant="outline" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "decline" })} style={{ flex: 1 }} /> : null}
            </Row>
          ) : null}
        </Card>
      ) : null}

      {confirmed ? (
        <Card tone={C.emerald} testID="request-confirmed-panel">
          <Row>
            <Feather name="check-circle" size={20} color={C.emeraldText} />
            <T v="h3" color={C.emeraldText} style={{ flex: 1 }}>Ride confirmed</T>
          </Row>
          {money}
          {price == null ? <T v="small">{c.fare_proposal ? `Agreed fare ${formatMoney(c.fare_proposal.result.total, c.currency)}` : "No price was set on this ride. Agree it in chat."}</T> : null}
          {c.pickup_point ? <T testID="confirmed-pickup">Pickup: {c.pickup_point.label}</T> : null}
          {vehicleRide.participation === "will_book" ? (
            <Notice color={C.amber} testID="mark-booked-panel">
              <View style={{ gap: 8 }}>
                <T v="small" color={C.text}>{iAmOwner ? "Book the cab in your Ola / Uber / Rapido app, then enter the real booking here." : `${vehicleRide.owner_name} still needs to book the cab — you'll get an alert when it's booked.`}</T>
                {iAmOwner ? (
                  <>
                    <View style={styles.wrapRow}>
                      {CAB_PROVIDERS.map((m) => <Chip key={m} testID={`mark-booked-provider-${m}`} label={MODE_LABELS[m]} active={bookedProvider === m} onPress={() => setBookedProvider(m)} />)}
                    </View>
                    <Row>
                      <Field testID="mark-booked-fare-input" keyboardType="decimal-pad" mono value={bookedFare} onChangeText={setBookedFare} placeholder="Booked fare (₹)" style={{ flex: 1 }} />
                      <Btn testID="mark-booked-button" label="I've booked it" loading={markBooked.isPending} disabled={!(Number(bookedFare) > 0)} onPress={() => markBooked.mutate()} />
                    </Row>
                  </>
                ) : null}
              </View>
            </Notice>
          ) : null}
        </Card>
      ) : null}

      {confirmed ? <RideTime c={c} finishId={iAmOwner ? vehicleRide.id : undefined} /> : null}
      {confirmed ? <PartnerCard connectionId={c.id} /> : null}
      {riders.isSuccess ? <Card><Passengers people={onRide} title="Who is on this ride" testID="co-passengers" /></Card> : null}

      {sameRoute ? (
        <Card testID="request-route">
          <T v="h3">You are both going the same way</T>
          <RouteLines pickup={myRide.pickup_label} destination={myRide.destination_label} />
        </Card>
      ) : (
        people.map(({ name, ride }) => (
          <Card key={ride.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <T v="h3">{name === "You" ? "Your route" : `${name}'s route`}</T>
              <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} />
            </Row>
            <RouteLines pickup={ride.pickup_label} destination={ride.destination_label} />
          </Card>
        ))
      )}


      {(c.status === "pending" || c.status === "accepted" || confirmed) ? (
        <View style={{ borderTopWidth: 1, borderTopColor: tint(C.rose, 0.2), paddingTop: 8 }}>
          <Btn testID="request-detail-cancel" variant="ghost" disabled={act.isPending} label={confirmed ? "Cancel this shared ride" : "Cancel request"} onPress={() => ask(confirmed ? "Cancel this shared ride?" : "Cancel this request?", "The other traveller is told.", "Yes, cancel", () => act.mutate({ id: c.id, action: "cancel" }))} />
        </View>
      ) : null}
      <ReportBlock connectionId={c.id} otherName={other} />
    </Screen>
  );
}
