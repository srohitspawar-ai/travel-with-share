import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import DateTimeField from "@/components/DateTimeField";
import MapView from "@/components/MapView";
import PlacePicker, { resultToPlace, reversePlace } from "@/components/PlacePicker";
import { useProfile } from "@/components/ProfileCard";
import { FinishRide } from "@/components/RideParts";
import RadiusSelector from "@/components/RadiusSelector";
import { Btn, Chip, Chips, Collapsible, Field, Notice, Row, Screen, Section, styles, T, Toggle } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/api";
import { useDisplayName } from "@/lib/auth";
import { CAB_PROVIDERS, currencySymbol, errorMessage, formatKm, formatMoney, MODE_LABELS, PARTICIPATION, windowLabel } from "@/lib/format";
import { C } from "@/lib/theme";
import { howLong } from "@/lib/rideTime";
import { toast } from "@/lib/toast";
import { driveMinutes } from "@/lib/traffic";
import type { ArrivalInfo, FareEstimate, FlightStatus, GeoPoint, Participation, Place, Ride, RideCreate, RideMode, RouteInfo, VehicleType } from "@/lib/types";

const PARTICIPATIONS: Participation[] = ["will_book", "booked", "own_car"];
const DETOURS = [0.5, 1, 2, 3, 5, 10];
const WINDOWS = [15, 30, 60, 120, 240];
const EXIT_BUFFERS = [15, 30, 45, 60];
const APP_NOTE = "Book your Ola / Uber / Rapido in their own app as usual, then enter the fare shown there. TRAVEL WITH SHARE does not connect to those apps — there is no live booking data.";

export default function Broadcast() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ as?: string }>();
  const blocker = useQuery({ queryKey: ["rides", "blocker"], queryFn: () => apiGet<{ reason: string | null; ride_id?: string | null }>("/rides/blocker") });
  const defaultName = useDisplayName();
  const [name, setName] = useState(defaultName);
  const [participation, setParticipation] = useState<Participation>("will_book");
  const [mode, setMode] = useState<RideMode>("undecided");
  const [estimatedFare, setEstimatedFare] = useState("");
  const [estimateEdited, setEstimateEdited] = useState(false);
  const [ratePerKm, setRatePerKm] = useState("");
  const [pickup, setPickup] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [picking, setPicking] = useState<"pickup" | "destination" | null>(null);
  const [departure, setDeparture] = useState(() => new Date(Date.now() + 30 * 60_000));
  const [seats, setSeats] = useState(2);
  const [vehicle, setVehicle] = useState<VehicleType>("car");
  const maxSeats = participation === "own_car" && vehicle === "bike" ? 1 : 6;
  const [bookedFare, setBookedFare] = useState("");
  const [seatPrice, setSeatPrice] = useState("");
  const [fuelCost, setFuelCost] = useState("8");
  const [vehicleNote, setVehicleNote] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [destRadius, setDestRadius] = useState(1000);
  const [pickupRadius, setPickupRadius] = useState(500);
  const [maxDetour, setMaxDetour] = useState(3);
  const [windowMin, setWindowMin] = useState(60);
  const [arrivalOn, setArrivalOn] = useState(false);
  const [arrivalKind, setArrivalKind] = useState<ArrivalInfo["kind"]>("flight");
  const [arrivalNumber, setArrivalNumber] = useState("");
  const [arrivalAt, setArrivalAt] = useState(() => new Date(Date.now() + 2 * 3600_000));
  const [arrivalSource, setArrivalSource] = useState<ArrivalInfo["source"]>("manual");
  const [arrivalStatus, setArrivalStatus] = useState<string | null>(null);
  const [exitBuffer, setExitBuffer] = useState(30);
  const profile = useProfile();
  const isWoman = profile.data?.gender === "female";
  const [womenOnly, setWomenOnly] = useState(false);

  const chooseParticipation = (p: Participation) => {
    setParticipation(p);
    setMode(p === "own_car" ? "own_car" : p === "join" ? "none" : p === "booked" ? (CAB_PROVIDERS.includes(mode) ? mode : "uber") : CAB_PROVIDERS.includes(mode) ? mode : "undecided");
    if (p === "join" || (p === "own_car" && vehicle === "bike")) setSeats(1);
  };
  useEffect(() => {
    if (params.as && (PARTICIPATIONS as string[]).includes(params.as)) chooseParticipation(params.as as Participation);
    // only when arriving from an Explore quick action
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.as]);

  const live = useMutation({
    mutationFn: () => apiGet<FlightStatus>(`/travel/flight-status?flight=${encodeURIComponent(arrivalNumber.trim())}&date=${arrivalAt.toISOString().slice(0, 10)}`),
    onSuccess: (f) => {
      if (f.arrival_at) setArrivalAt(new Date(f.arrival_at));
      setArrivalSource("live");
      setArrivalStatus(f.status);
      if (f.lat != null && f.lng != null && f.airport_name) setPickup({ label: `${f.airport_name}${f.airport_iata ? ` (${f.airport_iata})` : ""}`, place_type: "airport", point: { lat: f.lat, lng: f.lng } });
      toast.success(`${f.flight_number}: ${f.status ?? "found"} — arrival time and airport filled in`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not fetch live flight status")),
  });

  const route = useQuery({
    queryKey: ["route-preview", pickup?.point, destination?.point],
    queryFn: () => apiGet<RouteInfo>(`/geo/route?from_lat=${pickup!.point.lat}&from_lng=${pickup!.point.lng}&to_lat=${destination!.point.lat}&to_lng=${destination!.point.lng}`),
    enabled: !!pickup && !!destination,
  });
  const estimate = useQuery({
    queryKey: ["fare-estimate", route.data?.distance_km, route.data?.duration_min, mode, ratePerKm],
    queryFn: () => apiGet<FareEstimate>(`/fare/estimate?distance_km=${route.data!.distance_km}&duration_min=${route.data!.duration_min}&provider=${mode === "none" || mode === "own_car" ? "undecided" : mode}${ratePerKm && Number(ratePerKm) >= 0 ? `&rate_per_km=${Number(ratePerKm)}` : ""}`),
    enabled: participation === "will_book" && !!route.data,
  });
  useEffect(() => {
    if (estimate.data && !estimateEdited) setEstimatedFare(String(estimate.data.estimated_fare));
  }, [estimate.data, estimateEdited]);

  const mapPick = useMutation({
    mutationFn: (p: GeoPoint) => reversePlace(p),
    onSuccess: (r, p) => {
      const place = resultToPlace({ ...r, lat: p.lat, lng: p.lng });
      if (picking === "pickup") setPickup(place);
      else if (picking === "destination") setDestination(place);
      setPicking(null);
    },
    onError: () => toast.error("Could not identify that spot — try again"),
  });

  const create = useMutation({
    mutationFn: (body: RideCreate) => apiPost<Ride>("/rides", body),
    onSuccess: (ride) => {
      qc.invalidateQueries({ queryKey: ["rides"] });
      toast.success("Ride broadcast — finding matches");
      setPickup(null);
      setDestination(null);
      router.push(`/matches?ride=${ride.id}` as Href);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not broadcast the ride")),
  });

  const sym = currencySymbol("INR");
  const problems = useMemo(() => {
    const p: string[] = [];
    if (!name.trim()) p.push("your display name");
    if (!pickup) p.push("a pickup point");
    if (!destination) p.push("a destination");
    if (arrivalOn && arrivalNumber.trim().length < 2) p.push(`the ${arrivalKind} number`);
    if (participation === "booked" && !(Number(bookedFare) > 0)) p.push("the booked fare");
    if (participation !== "join" && !(Number(seatPrice) > 0)) p.push("the price per seat");
    if (participation === "will_book" && !(Number(estimatedFare) > 0)) p.push("the estimated fare");
    if (participation === "own_car" && !(Number(fuelCost) > 0)) p.push("fuel cost per km");
    return p;
  }, [name, pickup, destination, participation, seatPrice, bookedFare, estimatedFare, fuelCost, arrivalOn, arrivalNumber, arrivalKind]);

  const submit = () => {
    if (problems.length) return toast.error(`Please add ${problems.join(", ")}`);
    create.mutate({
      owner_name: name.trim(),
      participation,
      mode,
      pickup: pickup!,
      destination: destination!,
      departure_at: arrivalOn ? new Date(arrivalAt.getTime() + exitBuffer * 60_000).toISOString() : departure.toISOString(),
      arrival: arrivalOn ? { kind: arrivalKind, number: arrivalNumber.trim().toUpperCase(), arrival_at: arrivalAt.toISOString(), source: arrivalSource, status: arrivalStatus } : null,
      women_only: isWoman && womenOnly,
      seats_total: Math.min(seats, maxSeats),
      seat_price: participation === "join" ? null : Number(seatPrice),
      vehicle_type: participation === "own_car" ? vehicle : null,
      booked_fare: participation === "booked" ? Number(bookedFare) : null,
      estimated_fare: participation === "will_book" ? Number(estimatedFare) : null,
      fuel_cost_per_km: participation === "own_car" ? Number(fuelCost) : null,
      vehicle_note: vehicleNote.trim() || null,
      vehicle_number: participation === "own_car" ? vehicleNumber.trim() || null : null,
      preferences: { dest_radius_m: destRadius, pickup_radius_m: pickupRadius, max_detour_km: maxDetour, time_window_min: windowMin },
      currency: "INR",
    });
  };

  const points = useMemo(() => [...(pickup ? [{ point: pickup.point, color: C.sky, label: "Pickup" }] : []), ...(destination ? [{ point: destination.point, color: C.emerald, label: "Destination" }] : [])], [pickup, destination]);
  const circles = useMemo(() => [...(pickup ? [{ center: pickup.point, radius_m: pickupRadius, color: C.sky }] : []), ...(destination ? [{ center: destination.point, radius_m: destRadius, color: C.emerald }] : [])], [pickup, destination, pickupRadius, destRadius]);
  const lines = useMemo(() => (route.data ? [{ coords: route.data.geometry, color: C.sky, dashed: route.data.source === "estimate" }] : []), [route.data]);

  if (blocker.data?.reason)
    return (
      <Screen testID="broadcast-screen">
        <Notice color={C.amber} testID="broadcast-blocked">{blocker.data.reason}</Notice>
        {blocker.data.ride_id ? <FinishRide rideId={blocker.data.ride_id} testID="publish-finish-ride" /> : null}
        <Btn label="Go to My rides" variant={blocker.data.ride_id ? "outline" : "primary"} onPress={() => router.push("/my-rides" as Href)} />
      </Screen>
    );

  return (
    <Screen testID="broadcast-screen">
      <View>
        <T v="h1">Where are you going?</T>
        <T v="small">Broadcast your journey — let's travel together and share the fare!</T>
      </View>
      <View style={{ gap: 6 }}>
        <MapView testID="broadcast-map" height={210} points={points} circles={circles} lines={lines} highlight={!!picking} onMapClick={picking ? (p) => mapPick.mutate(p) : undefined} />
        <T v="tiny" testID="broadcast-route-summary">
          {mapPick.isPending ? "Identifying the spot…" : picking ? `Tap the map to set the ${picking}` : route.data ? `${formatKm(route.data.distance_km)} · about ${howLong(driveMinutes(route.data.distance_km, arrivalOn ? new Date() : departure, route.data.duration_min) * 60_000)} with traffic${route.data.source === "estimate" ? " (estimated distance)" : ""}` : "Choose pickup and destination to preview the route"}
        </T>
      </View>

      <Section title="How are you travelling?">
        {PARTICIPATIONS.map((p) => (
          <Toggle key={p} testID={`broadcast-participation-${p}`} title={PARTICIPATION[p].title} sub={PARTICIPATION[p].short} value={participation === p} onChange={() => chooseParticipation(p)} color={C.sky} />
        ))}
        {participation === "own_car" ? (
          <View style={{ gap: 8 }}>
            <T v="h3">What are you driving?</T>
            <Chips id="broadcast-vehicle" options={["car", "bike"] as VehicleType[]} value={vehicle} onChange={(v) => { setVehicle(v); if (v === "bike") setSeats(1); }} label={(v) => (v === "car" ? "Car" : "Bike · 1 seat")} />
          </View>
        ) : null}
        {participation === "will_book" || participation === "booked" ? (
          <View style={{ gap: 8 }}>
            <T v="h3">{participation === "booked" ? "Which cab did you book?" : "Which cab will you book?"}</T>
            <Chips id="broadcast-provider" options={participation === "booked" ? CAB_PROVIDERS : [...CAB_PROVIDERS, "undecided" as RideMode]} value={mode} onChange={setMode} label={(m) => (m === "undecided" ? "Not decided" : MODE_LABELS[m])} />
          </View>
        ) : null}
        {participation === "will_book" ? <Notice color={C.amber} testID="broadcast-planned-note">Your ride will show as "Planned — not booked yet". Find co-travellers first, agree who books, then book in the cab app and mark it as booked.</Notice> : null}
        {participation === "booked" ? <Notice color={C.sky}>{APP_NOTE}</Notice> : null}
      </Section>

      <Section title="Route">
        <PlacePicker id="pickup" title="Pickup" accent={C.sky} value={pickup} onChange={setPickup} pickingOnMap={picking === "pickup"} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} near={destination?.point} />
        <PlacePicker id="destination" title="Destination" accent={C.emerald} value={destination} onChange={setDestination} pickingOnMap={picking === "destination"} onPickOnMap={() => setPicking(picking === "destination" ? null : "destination")} near={pickup?.point} />
      </Section>

      <Collapsible testID="arrival-section" title="Arriving by flight or train?" note={arrivalOn ? "Arrival mode is on" : "Optional"}>
        <Toggle testID="arrival-mode-toggle" title="Airport / station arrival mode" sub="Post now — your ride broadcasts automatically when you land" value={arrivalOn} onChange={setArrivalOn} />
        {arrivalOn ? (
          <View style={{ gap: 12 }}>
            <Row>
              {(["flight", "train"] as const).map((k) => (
                <Chip key={k} testID={`arrival-kind-${k}`} label={k === "flight" ? "Flight" : "Train"} color={C.indigo} active={arrivalKind === k} onPress={() => { setArrivalKind(k); setArrivalSource("manual"); }} />
              ))}
            </Row>
            <Field testID="arrival-number-input" label={arrivalKind === "flight" ? "Flight number" : "Train number"} value={arrivalNumber} autoCapitalize="characters" onChangeText={(t) => { setArrivalNumber(t); setArrivalSource("manual"); }} placeholder={arrivalKind === "flight" ? "6E 2134" : "12628"} maxLength={12} mono />
            <DateTimeField testID="arrival-time-input" label="Arrival time" value={arrivalAt} onChange={(d) => { setArrivalAt(d); setArrivalSource("manual"); }} />
            {arrivalKind === "flight" ? <Btn testID="arrival-live-lookup-button" label="Get live arrival time & airport" icon="send" variant="outline" loading={live.isPending} disabled={arrivalNumber.trim().length < 2} onPress={() => live.mutate()} /> : null}
            {arrivalSource === "live" ? <T v="tiny" color={C.emeraldText} testID="arrival-live-badge">Live status: {arrivalStatus ?? "found"}</T> : null}
            {arrivalKind === "train" ? <T v="tiny">Train times are entered manually — there is no public live-status feed for Indian Railways.</T> : null}
            <T v="h3">Time to exit after arrival</T>
            <Chips id="arrival-exit" options={EXIT_BUFFERS} value={exitBuffer} onChange={setExitBuffer} label={(v) => `${v} min`} color={C.indigo} />
          </View>
        ) : null}
      </Collapsible>

      <Section title="When & who">
        {!arrivalOn ? <DateTimeField testID="broadcast-departure-input" label="Departure" value={departure} onChange={setDeparture} /> : null}
        <Field testID="broadcast-name-input" label="Your display name" value={name} onChangeText={setName} maxLength={60} />
        <View style={{ gap: 6 }}>
          <T v="tiny">{participation === "join" ? "Seats needed" : "Seats to share"}</T>
          <Row>
            <Btn testID="broadcast-seats-decrement" label="−" variant="outline" onPress={() => setSeats(Math.max(1, seats - 1))} style={{ width: 48 }} />
            <T v="h2" testID="broadcast-seats-value" style={{ minWidth: 30, textAlign: "center" }}>{String(Math.min(seats, maxSeats))}</T>
            <Btn testID="broadcast-seats-increment" label="+" variant="outline" disabled={seats >= maxSeats} onPress={() => setSeats(Math.min(maxSeats, seats + 1))} style={{ width: 48 }} />
          </Row>
        </View>
        {participation !== "join" ? <Field testID="broadcast-seat-price-input" label={`Price per seat (${sym})`} keyboardType="decimal-pad" mono value={seatPrice} onChangeText={setSeatPrice} placeholder="Each rider pays" /> : null}
        {participation === "booked" ? <Field testID="broadcast-booked-fare-input" label={`Booked fare (${sym})`} keyboardType="decimal-pad" mono value={bookedFare} onChangeText={setBookedFare} placeholder="As shown in the app" /> : null}
        {participation === "own_car" ? <Field testID="broadcast-fuel-cost-input" label={`Fuel cost (${sym}/km)`} keyboardType="decimal-pad" mono value={fuelCost} onChangeText={setFuelCost} /> : null}
        {participation === "will_book" ? (
          <Notice color={C.amber}>
            <View style={{ gap: 8 }}>
              <Row style={{ alignItems: "flex-start" }}>
                <Field testID="broadcast-estimated-fare-input" label={`Estimated fare (${sym})`} keyboardType="decimal-pad" mono value={estimatedFare} onChangeText={(t) => { setEstimatedFare(t); setEstimateEdited(true); }} placeholder="Choose route first" style={{ flex: 1 }} />
                <Field testID="broadcast-rate-input" label={`Rate (${sym}/km)`} keyboardType="decimal-pad" mono value={ratePerKm || (estimate.data ? String(estimate.data.rate_per_km) : "")} onChangeText={(t) => { setRatePerKm(t); setEstimateEdited(false); }} style={{ flex: 1 }} />
              </Row>
              <T v="tiny" color={C.amberText} testID="broadcast-estimate-note">
                {estimate.data ? `Suggested ${formatMoney(estimate.data.estimated_fare)} = ${formatMoney(estimate.data.base_fare)} base + ${formatMoney(estimate.data.rate_per_km)}/km × ${estimate.data.distance_km} km + ${formatMoney(estimate.data.rate_per_min)}/min. ${estimate.data.note}` : "Pick pickup and destination to get a suggested estimate — you can edit it."}
              </T>
            </View>
          </Notice>
        ) : null}
        {participation === "own_car" ? <Field testID="broadcast-vehicle-number-input" label="Vehicle number (optional). Only a confirmed rider sees it." value={vehicleNumber} autoCapitalize="characters" onChangeText={(t) => setVehicleNumber(t.toUpperCase())} maxLength={15} placeholder="MH 12 AB 1234" /> : null}
        <Field testID="broadcast-vehicle-note-input" label="Vehicle / note (optional)" value={vehicleNote} onChangeText={setVehicleNote} maxLength={120} placeholder="White Swift, Gate 4" />
      </Section>

      <Section title="Who should match" testID="women-only-section">
        {isWoman ? (
          <Toggle testID="women-only-toggle" title="Women-only ride" sub="Only women travellers can see and join" value={womenOnly} onChange={setWomenOnly} color={C.fuchsia} />
        ) : (
          <Notice color={C.fuchsia}>Women-only rides: set "Woman" in Profile to offer or join them.</Notice>
        )}
      </Section>

      <Collapsible testID="advanced-section" title="Advanced matching" note="Search radius, detour and time flexibility">
        <RadiusSelector id="destination" label="Destination search radius" value={destRadius} onChange={setDestRadius} color={C.emerald} />
        <RadiusSelector id="pickup" label="Pickup search radius" value={pickupRadius} onChange={setPickupRadius} color={C.sky} />
        <T v="h3">Maximum extra detour</T>
        <Chips id="broadcast-detour" options={DETOURS} value={maxDetour} onChange={setMaxDetour} label={(v) => `${v} km`} color={C.amber} />
        <T v="h3">Departure flexibility</T>
        <View style={styles.wrapRow}>
          {WINDOWS.map((w) => (
            <Chip key={w} testID={`broadcast-window-${w}`} label={windowLabel(w)} active={windowMin === w} onPress={() => setWindowMin(w)} />
          ))}
        </View>
      </Collapsible>

      <Btn testID="broadcast-submit-button" big icon="radio" loading={create.isPending} label={participation === "join" ? "Broadcast — find me a ride" : "Broadcast — who wants to join me?"} onPress={submit} />
    </Screen>
  );
}
