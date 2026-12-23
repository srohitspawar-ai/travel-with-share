import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import ChatPanel from "@/components/ChatPanel";
import ContactPanel from "@/components/ContactPanel";
import FareCalculatorForm, { defaultFareInput, FareLiveResult, FareResultView, useFareResult } from "@/components/FareCalculator";
import PlacePicker from "@/components/PlacePicker";
import { ParticipationBadge, RouteLines } from "@/components/RideCard";
import { Btn, Card, Chip, Field, Loading, Notice, Pill, Row, Screen, styles, T } from "@/components/ui";
import { useConnectionAction } from "@/lib/connectionAction";
import { apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { CAB_PROVIDERS, CONN_TONE, CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney, MODE_LABELS } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { CoRider, Connection, FareInput, Place, Ride, RideMode } from "@/lib/types";

type Side = "host" | "requester";

/** Mirrors backend _resolve_booker: whose vehicle / booking carries the journey. */
function vehicleSide(c: Connection, choice: Side): Side {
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
  if (c.rated_by.includes(me)) return <T v="tiny" testID="rating-done" style={{ textAlign: "center" }}>You rated {other}. Thanks for helping travellers choose trusted matches.</T>;
  return (
    <Card tone={C.amber} testID="rating-panel">
      <T v="h2">How was travelling with {other}?</T>
      <Row gap={4}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} testID={`rating-star-${n}`} accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`} onPress={() => setStars(n)} hitSlop={4} style={{ padding: 4 }}>
            <Feather name="star" size={32} color={n <= stars ? C.amber : C.line} />
          </Pressable>
        ))}
      </Row>
      <Field testID="rating-comment-input" value={comment} maxLength={300} onChangeText={setComment} placeholder="Optional: punctual, friendly, clean cab…" />
      <Btn testID="rating-submit-button" label="Submit rating" variant="amber" disabled={!stars} loading={rate.isPending} onPress={() => rate.mutate()} />
    </Card>
  );
}

const STEPS = ["Interested", "Accepted", "Pickup", "Completed"];

export default function RequestDetail() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const qc = useQueryClient();
  const act = useConnectionAction();
  const q = useQuery({ queryKey: ["connection", id], queryFn: () => apiGet<Connection>(`/connections/${id}`), refetchInterval: 15_000 });
  // Either traveller marking their ride "Completed" finishes the shared journey.
  const rideIds = q.data?.status === "confirmed" ? [q.data.to_ride.id, q.data.from_ride.id] : [];
  const rideStates = useQueries({ queries: rideIds.map((rideId) => ({ queryKey: ["rides", rideId], queryFn: () => apiGet<Ride>(`/rides/${rideId}`), refetchInterval: 30_000 })) });
  const completed = rideStates.some((r) => r.data?.status === "completed");
  const c = q.data;
  const co = useQuery({ queryKey: ["co-riders", id], queryFn: () => apiGet<CoRider[]>(`/connections/${id}/co-riders`), enabled: !!c && c.status === "accepted" });

  const [editing, setEditing] = useState<"place" | "fare" | null>(null);
  const [newPlace, setNewPlace] = useState<Place | null>(null);
  const [newFare, setNewFare] = useState(false);
  const [bookerChoice, setBookerChoice] = useState<Side>("host");
  const [fare, setFare] = useState<FareInput | null>(null);
  const [formKey, setFormKey] = useState(0);
  const calc = useFareResult(fare ?? defaultFareInput());
  useEffect(() => {
    if (!c || fare) return;
    if (c.fare_proposal) return setFare(c.fare_proposal.input);
    if (c.status !== "accepted" || co.isSuccess || co.isError) setFare(initialFare(c, co.data ?? [], vehicleSide(c, bookerChoice)));
  }, [c, fare, co.isSuccess, co.isError, co.data, bookerChoice]);
  const replaceFare = (f: FareInput) => {
    setFare(f);
    setFormKey((k) => k + 1);
  };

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

  if (q.isError) return <Screen testID="request-detail-screen"><Notice color={C.rose} testID="request-detail-error">{errorMessage(q.error, "Request not found")}</Notice></Screen>;
  if (!c || !fare) return <Screen><Loading testID="request-detail-loading" /></Screen>;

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
    vehicleRide.participation === "will_book" ? `Cab not booked yet — ${iAmBooker ? "you" : bookerName} will book`
      : vehicleRide.participation === "booked" ? `${MODE_LABELS[vehicleRide.mode]} booked by ${iAmBooker ? "you" : bookerName}`
        : vehicleRide.participation === "own_car" ? `${iAmBooker ? "You drive" : `${bookerName} drives`} (own car)` : "";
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
    <Screen testID="request-detail-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <T v="h1">Sharing with {other}</T>
          <T v="small">{`${formatDeparture(c.to_ride.departure_at)} · ${isHost ? "your broadcast" : `${c.host_name}'s broadcast`}`}</T>
          {bookingState ? <T v="tiny" testID="request-booking-state" color={vehicleRide.participation === "will_book" ? C.amberText : C.skyText} style={{ marginTop: 4, fontWeight: "700" }}>{bookingState}</T> : null}
        </View>
        <Pill testID="request-detail-status" label={CONNECTION_STATUS_LABELS[c.status]} tone={CONN_TONE[c.status]} />
      </Row>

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

      {sameRoute ? (
        <Card testID="request-route">
          <T v="h3">You are both going the same way</T>
          <RouteLines pickup={myRide.pickup_label} destination={myRide.destination_label} />
          {people.map(({ name, ride }) => (
            <Row key={ride.id} style={{ justifyContent: "space-between" }}>
              <T v="small">{name}</T>
              <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} />
            </Row>
          ))}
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

      {c.status === "pending" ? (
        <Card tone={C.amber}>
          {isHost ? (
            <>
              <T v="small" color={C.text}>{c.requester_name} wants to share your ride. Accept to plan the ride together.</T>
              <Row>
                <Btn testID="request-detail-accept" label="Accept" variant="success" loading={act.isPending} onPress={() => act.mutate({ id: c.id, action: "accept" })} style={{ flex: 1 }} />
                <Btn testID="request-detail-decline" label="Decline" variant="outline" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "decline" })} style={{ flex: 1 }} />
              </Row>
            </>
          ) : (
            <T v="small" color={C.text}>Waiting for {c.host_name} to accept your request.</T>
          )}
        </Card>
      ) : null}

      {c.status === "confirmed" && proposal ? (
        <Card tone={C.emerald} testID="request-confirmed-panel">
          <Row>
            <Feather name="check-circle" size={20} color={C.emeraldText} />
            <T v="h3" color={C.emeraldText} style={{ flex: 1 }}>{`Shared journey confirmed — ${proposal.input.fare_is_estimate ? "estimated" : "agreed"} fare ${formatMoney(proposal.result.total, c.currency)}`}</T>
          </Row>
          {proposal.auto_updated && proposal.previous_total != null ? <Notice color={C.sky} testID="fare-auto-updated-note">{`Shares recalculated with the real booked fare: estimate ${formatMoney(proposal.previous_total, c.currency)} → booked ${formatMoney(proposal.result.total, c.currency)}.`}</Notice> : null}
          {c.pickup_point ? <T testID="confirmed-pickup">Meet at: {c.pickup_point.label}</T> : null}
          {vehicleRide.participation === "will_book" ? (
            <Notice color={C.amber} testID="mark-booked-panel">
              <View style={{ gap: 8 }}>
                <T v="small" color={C.text}>{iAmBooker ? "Book the cab in your Ola / Uber / Rapido app, then enter the real booking here." : `${bookerName} still needs to book the cab — you'll get an alert when it's booked.`}</T>
                {iAmBooker ? (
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
          <FareResultView result={proposal.result} testID="confirmed-fare" />
        </Card>
      ) : null}

      {c.status === "confirmed" ? <RatePanel c={c} me={me} other={other} /> : null}

      {c.status === "accepted" ? (
        <Card testID="ride-plan">
          <T v="h2">Ride plan</T>
          <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <T v="tiny">Meet at</T>
              <T testID="plan-place">{place?.label ?? "Choose a meeting place"}</T>
            </View>
            <Btn testID="plan-change-place" variant="ghost" label={editing === "place" ? "Close" : "Change"} onPress={() => setEditing(editing === "place" ? null : "place")} />
          </Row>
          {editing === "place" ? (
            <>
              <View style={styles.wrapRow}>
                {pickupChoices.map((p) => (
                  <Chip key={p.id} testID={`pickup-suggest-${p.id}`} label={p.text} active={false} onPress={() => { setNewPlace(p.place); setEditing(null); }} />
                ))}
              </View>
              <PlacePicker id="meeting" title="Or search another place" showNearby={false} accent={C.sky} value={null} onChange={(p) => { if (p) { setNewPlace(p); setEditing(null); } }} near={c.to_ride.pickup_point?.point} />
            </>
          ) : null}

          <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <T v="tiny">{(sendFare ? fare.fare_is_estimate : proposal!.input.fare_is_estimate) ? "Estimated total fare" : "Total fare"}</T>
              <T v="h1" testID="plan-total">{fareMissing ? "Not set" : result ? formatMoney(result.total, c.currency) : "…"}</T>
            </View>
            <Btn testID="plan-change-fare" variant="ghost" label={editing === "fare" ? "Done" : "Change"} onPress={() => { if (editing === "fare") return setEditing(null); if (!newFare && proposal) replaceFare(proposal.input); setEditing("fare"); }} />
          </Row>
          {!fareMissing ? result?.shares.map((sh, i) => (
            <Row key={i} style={{ justifyContent: "space-between" }}>
              <T v="small">{sh.name === myRide.owner_name ? "You pay" : `${sh.name} pays`}</T>
              <T v="small">{formatMoney(sh.total, c.currency)}</T>
            </Row>
          )) : null}
          {editing === "fare" ? (
            <View testID="fare-proposal-form" style={{ gap: 12 }}>
              {(co.data?.length ?? 0) > 0 ? <Notice color={C.emerald} testID="fare-group-note">{`Group split: ${co.data!.map((r) => r.name).join(", ")} already confirmed on this ride, so the fare is shared between ${fare.passengers.length} travellers.`}</Notice> : null}
              <FareCalculatorForm value={fare} onChange={(f) => { setFare(f); setNewFare(true); }} lockMode formKey={`f${formKey}`} />
              <FareLiveResult input={fare} />
            </View>
          ) : null}

          {bothPlanning && !proposal ? (
            <View testID="booker-panel" style={{ gap: 8 }}>
              <T v="tiny">Who will book the cab?</T>
              <Row>
                {(["host", "requester"] as const).map((sd) => (
                  <Chip key={sd} testID={`booker-choice-${sd}`} color={C.amber} active={bookerChoice === sd} label={(sd === "host" ? c.host_id : c.requester_id) === me ? "I'll book" : `${sd === "host" ? c.host_name : c.requester_name} books`} onPress={() => { setBookerChoice(sd); replaceFare(initialFare(c, co.data ?? [], sd)); }} />
                ))}
              </Row>
            </View>
          ) : null}

          {waiting ? (
            <Notice color={C.sky} testID="plan-waiting">{`Sent. Waiting for ${other} to tap Confirm.`}</Notice>
          ) : (
            <Btn testID="plan-submit" big icon="thumbs-up" variant="success" loading={submit.isPending} disabled={blocked} label={planLabel} onPress={() => submit.mutate()} />
          )}
        </Card>
      ) : null}

      {c.status === "accepted" || c.status === "confirmed" ? <ContactPanel connectionId={c.id} otherName={other} /> : null}
      {c.status === "accepted" || c.status === "confirmed" ? <ChatPanel connectionId={c.id} me={me} otherName={other} /> : null}

      {!completed && (c.status === "pending" || c.status === "accepted" || c.status === "confirmed") ? (
        <View style={{ borderTopWidth: 1, borderTopColor: tint(C.rose, 0.2), paddingTop: 8 }}>
          <Btn testID="request-detail-cancel" variant="ghost" disabled={act.isPending} label={c.status === "confirmed" ? "Cancel this shared ride" : "Cancel request"} onPress={() => act.mutate({ id: c.id, action: "cancel" })} />
        </View>
      ) : null}
    </Screen>
  );
}
