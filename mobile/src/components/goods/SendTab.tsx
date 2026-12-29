import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import { useDisplayName } from "@/lib/auth";
import { km } from "@/lib/distance";
import { errorMessage, formatDeparture, formatMoney, shortPlace } from "@/lib/format";
import { BANNED, MAX_VALUE, VEHICLE_KINDS, type ParcelSummary, type Trip } from "@/lib/goods";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Place } from "@/lib/types";
import { Reviews, Tick } from "../bits";
import PhotoField from "../PhotoField";
import PlacePicker from "../PlacePicker";
import { Btn, Card, Empty, Field, Loading, Row, T } from "../ui";
import { VehicleCheck, VerifiedBadge } from "./Checks";
import MyGoods from "./MyGoods";

function SendForm({ trip, from, to }: { trip: Trip; from: Place; to: Place }) {
  const router = useRouter();
  const name = useDisplayName();
  const [what, setWhat] = useState("");
  const [weight, setWeight] = useState("");
  const [photo, setPhoto] = useState("");
  const [ok, setOk] = useState(false);
  const send = useMutation({
    mutationFn: () => apiPost<ParcelSummary>(`/goods/trips/${trip.id}/parcels`, { what: what.trim(), weight_kg: Number(weight), photo, sender_name: name, nothing_banned: ok, vehicle_checked: true, pickup: from, drop: to }),
    onSuccess: (p) => { toast.success("Request sent to the carrier"); router.push(`/goods/parcels/${p.id}` as Href); },
    onError: (e) => toast.error(errorMessage(e, "Check the details and try again")),
  });
  const kg = Number(weight);
  const ready = what.trim().length >= 3 && kg >= 1 && kg <= trip.free_kg && !!photo && ok;
  return (
    <View style={{ gap: 10 }}>
      <Field testID="parcel-what" label="What are you sending?" value={what} onChangeText={setWhat} maxLength={60} />
      <Field testID="parcel-weight" label="Weight (kg)" value={weight} onChangeText={(t) => setWeight(t.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6} />
      {kg > trip.free_kg ? <T v="tiny" testID="parcel-too-heavy" color={C.roseText}>{`Only ${trip.free_kg} kg is free`}</T> : null}
      <PhotoField testID="parcel-photo" label="Photo of the parcel" value={photo} onChange={setPhoto} />
      <Tick testID="parcel-declare" checked={ok} onChange={setOk}>{`My parcel has nothing banned (${BANNED}) and is worth less than ${formatMoney(MAX_VALUE)}.`}</Tick>
      <Btn testID="parcel-send" big variant="success" label={`Ask to send${trip.price > 0 ? `, ${formatMoney(trip.price)}` : ""}`} disabled={!ready} loading={send.isPending} onPress={() => send.mutate()} />
      <T v="tiny" style={{ textAlign: "center" }}>{trip.price > 0 ? "Pay the carrier directly by cash or UPI." : "Next: chat with the truck owner and agree the price."}</T>
    </View>
  );
}

export default function SendTab() {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [chosen, setChosen] = useState("");
  const [checked, setChecked] = useState("");
  // Vehicles are listed only for a searched route, never to everyone.
  const qs = from && to ? `from_lat=${from.point.lat}&from_lng=${from.point.lng}&to_lat=${to.point.lat}&to_lng=${to.point.lng}` : "";
  const q = useQuery({ queryKey: ["goods", "trips", qs], queryFn: () => apiGet<Trip[]>(`/goods/trips?${qs}`), enabled: !!qs, refetchInterval: 30_000 });
  // Nothing found: maybe the vehicle goes to another village with the same name.
  const names = from && to ? `&from_name=${encodeURIComponent(from.label)}&to_name=${encodeURIComponent(to.label)}` : "";
  const same = useQuery({ queryKey: ["goods", "same-name", qs], queryFn: () => apiGet<{ pickup: Place; destination: Place }[]>(`/goods/trips/same-name?${qs}${names}`), enabled: !!qs && q.data?.length === 0, refetchInterval: 30_000 });
  const others = q.data?.length === 0 ? (same.data ?? []) : [];
  return (
    <>
      <Card>
        <PlacePicker id="pickup" title="From" accent={C.sky} value={from} onChange={setFrom} near={to?.point} showNearby={false} />
        <PlacePicker id="destination" title="To" accent={C.emerald} value={to} onChange={setTo} near={from?.point} showNearby={false} />
      </Card>
      {!qs ? <T v="small" testID="goods-search-hint" style={{ textAlign: "center" }}>Choose From and To to see vehicles going your way.</T> : null}
      {qs && q.isPending ? <Loading /> : null}
      {q.isError ? <T v="small" color={C.roseText}>Could not load the trips.</T> : null}
      {q.data?.length ? <T v="h2">Vehicles with space</T> : null}
      {to && others.length ? (
        <Card tone={C.amber} testID="goods-same-name">
          <T v="h3" color={C.amberText}>Did you mean another place with this name?</T>
          <T v="small">There is a vehicle, but it goes to a different one.</T>
          {others.map((o, i) => (
            <View key={i} style={{ gap: 6 }}>
              <T v="small" color={C.text}>{`${shortPlace(o.pickup.label)} → ${o.destination.label}`}</T>
              <T v="tiny">{`${Math.round(km(to.point.lat, to.point.lng, o.destination.point.lat, o.destination.point.lng))} km away from the ${shortPlace(to.label)} you chose`}</T>
              <Btn testID={`goods-use-place-${i}`} label="Yes, use this place" variant="amber" onPress={() => { setFrom(o.pickup); setTo(o.destination); }} />
            </View>
          ))}
        </Card>
      ) : null}
      {q.data?.length === 0 && !others.length ? <Empty testID="goods-no-trips" title="No goods vehicle on this route yet" body="Some villages have the same name, so check that From and To show the right district." /> : null}
      {q.data?.map((t) => (
        <Card key={t.id} testID={`goods-trip-${t.id}`}>
          <T v="h3">{`${t.carrier_name}, ${VEHICLE_KINDS[t.vehicle_kind]}`}</T>
          <Row style={{ flexWrap: "wrap" }}><VerifiedBadge verified={t.verified} />{t.rating != null ? <Reviews path={`/users/${t.carrier_id}/reviews`} average={t.rating} count={t.rating_count} name={t.carrier_name} /> : null}</Row>
          <T v="small">{`${shortPlace(t.pickup.label)} → ${shortPlace(t.destination.label)}, ${formatDeparture(t.departure_at)}`}</T>
          <T v="h2" color={C.emeraldText}>{`${t.free_kg} kg free${t.price > 0 ? `, ${formatMoney(t.price)} per parcel` : ""}`}</T>
          {t.note ? <T v="small">{t.note}</T> : null}
          {from && to ? (chosen !== t.id ? <Btn testID={`goods-choose-${t.id}`} label="Send with this vehicle" onPress={() => setChosen(t.id)} /> : checked === t.id ? <SendForm trip={t} from={from} to={to} /> : <VehicleCheck tripId={t.id} onChecked={() => setChecked(t.id)} />) : null}
        </Card>
      ))}
      <MyGoods past={false} />
    </>
  );
}
