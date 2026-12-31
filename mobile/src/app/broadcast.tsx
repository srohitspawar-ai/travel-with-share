import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Rows, Segments } from "@/components/bits";
import DateTimeField from "@/components/DateTimeField";
import MapView from "@/components/MapView";
import PlacePicker, { resultToPlace, reversePlace } from "@/components/PlacePicker";
import { useProfile } from "@/components/ProfileCard";
import { FinishRide } from "@/components/RideParts";
import { Btn, Field, Notice, Row, Screen, styles, T } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/api";
import { useDisplayName } from "@/lib/auth";
import { CAB_PROVIDERS, errorMessage, formatDeparture, formatKm, formatMoney, MODE_LABELS } from "@/lib/format";
import { howLong } from "@/lib/rideTime";
import { C, F } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { driveMinutes } from "@/lib/traffic";
import type { ArrivalInfo, FareEstimate, FlightStatus, GeoPoint, Place, Ride, RideCreate, RideMode, RouteInfo, VehicleType } from "@/lib/types";

type Way = "own_car" | "booked" | "will_book";
type Day = "today" | "tomorrow" | "other";
const WAYS = [["own_car", "My car or bike"], ["booked", "Cab, booked"], ["will_book", "I will book"]] as const;
const DAYS = [["today", "Today"], ["tomorrow", "Tomorrow"], ["other", "Other day"]] as const;
const HOW_NEAR = [["nearby", "Very near"], ["balanced", "Near"], ["flexible", "Far too"]] as const;
/** The same three as on the website (MatchSettings.tsx). */
const NEAR = {
  nearby: { pickup_radius_m: 500, dest_radius_m: 1000, max_detour_km: 1, time_window_min: 30 },
  balanced: { pickup_radius_m: 2000, dest_radius_m: 2000, max_detour_km: 3, time_window_min: 60 },
  flexible: { pickup_radius_m: 5000, dest_radius_m: 5000, max_detour_km: 10, time_window_min: 120 },
};
const EXIT_MINUTES = ["15", "30", "45", "60"] as const;

const place = (json?: string): Place | null => {
  try {
    return json ? (JSON.parse(json) as Place) : null;
  } catch {
    return null;
  }
};

function Part({ label, children, style }: { label: string; children: React.ReactNode; style?: object }) {
  return <View style={[{ gap: 8 }, style]}><T v="h3">{label}</T>{children}</View>;
}

function Switch({ id, title, text, on, onChange }: { id: string; title: string; text: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable testID={id} accessibilityRole="switch" accessibilityState={{ checked: on }} onPress={() => onChange(!on)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}><T v="h3">{title}</T><T v="small">{text}</T></View>
      <View style={[styles.track, { backgroundColor: on ? C.emerald : C.line }]}><View style={[styles.knob, { transform: [{ translateX: on ? 18 : 0 }] }]} /></View>
    </Pressable>
  );
}

export default function Broadcast() {
  const router = useRouter();
  const qc = useQueryClient();
  // "Publish my own ride" on Find a ride brings the places along.
  const params = useLocalSearchParams<{ as?: string; from?: string; to?: string }>();
  const blocker = useQuery({ queryKey: ["rides", "blocker"], queryFn: () => apiGet<{ reason: string | null; ride_id?: string | null }>("/rides/blocker") });
  const name = useDisplayName();
  const isWoman = useProfile().data?.gender === "female";

  const [way, setWay] = useState<Way>(WAYS.some(([w]) => w === params.as) ? (params.as as Way) : "own_car");
  const [vehicle, setVehicle] = useState<VehicleType>("car");
  const [cab, setCab] = useState<RideMode>("uber");
  const [pickup, setPickup] = useState<Place | null>(() => place(params.from));
  const [destination, setDestination] = useState<Place | null>(() => place(params.to));
  const [picking, setPicking] = useState<"pickup" | "destination" | null>(null);
  const [time, setTime] = useState(() => new Date(Date.now() + 30 * 60_000));
  const [day, setDay] = useState<Day>(() => (time.getDate() === new Date().getDate() ? "today" : "tomorrow"));
  const [seatsWanted, setSeats] = useState(2);
  const [typedPrice, setTypedPrice] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [note, setNote] = useState("");
  const [womenOnly, setWomenOnly] = useState(false);
  const [near, setNear] = useState<keyof typeof NEAR>("balanced");
  // Arriving by flight or train: the ride is shown only after landing.
  const [arriving, setArriving] = useState(false);
  const [kind, setKind] = useState<ArrivalInfo["kind"]>("flight");
  const [number, setNumber] = useState("");
  const [arrivalAt, setArrivalAt] = useState(() => new Date(Date.now() + 2 * 3600_000));
  const [live, setLive] = useState<string | null>(null);
  const [exit, setExit] = useState<(typeof EXIT_MINUTES)[number]>("30");

  const maxSeats = way === "own_car" && vehicle === "bike" ? 1 : 6;
  const seats = Math.min(seatsWanted, maxSeats);

  const leave = (): Date => {
    if (arriving) return new Date(arrivalAt.getTime() + Number(exit) * 60_000);
    if (day === "other") return time;
    const d = new Date();
    if (day === "tomorrow") d.setDate(d.getDate() + 1);
    d.setHours(time.getHours(), time.getMinutes(), 0, 0);
    return d;
  };
  const leaving = leave();

  const mapPick = useMutation({
    mutationFn: (p: GeoPoint) => reversePlace(p),
    onSuccess: (r, p) => {
      (picking === "pickup" ? setPickup : setDestination)(resultToPlace({ ...r, lat: p.lat, lng: p.lng }));
      setPicking(null);
    },
    onError: () => toast.error("Could not identify that spot — try again"),
  });

  const flight = useMutation({
    mutationFn: () => apiGet<FlightStatus>(`/travel/flight-status?flight=${encodeURIComponent(number.trim())}&date=${arrivalAt.toISOString().slice(0, 10)}`),
    onSuccess: (f) => {
      if (f.arrival_at) setArrivalAt(new Date(f.arrival_at));
      setLive(f.status ?? "Found");
      if (f.lat != null && f.lng != null && f.airport_name) setPickup({ label: `${f.airport_name}${f.airport_iata ? ` (${f.airport_iata})` : ""}`, place_type: "airport", point: { lat: f.lat, lng: f.lng } });
      toast.success("Landing time and airport are filled in");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not find this flight. Choose the time yourself.")),
  });

  const route = useQuery({
    queryKey: ["route-preview", pickup?.point, destination?.point],
    queryFn: () => apiGet<RouteInfo>(`/geo/route?from_lat=${pickup!.point.lat}&from_lng=${pickup!.point.lng}&to_lat=${destination!.point.lat}&to_lng=${destination!.point.lng}`),
    enabled: !!pickup && !!destination,
  });
  const estimate = useQuery({
    queryKey: ["fare-estimate", route.data?.distance_km, route.data?.duration_min],
    queryFn: () => apiGet<FareEstimate>(`/fare/estimate?distance_km=${route.data!.distance_km}&duration_min=${route.data!.duration_min}&provider=undecided`),
    enabled: way === "will_book" && !!route.data,
  });
  // The cab's usual fare shared by everyone in it, to the next ₹10. The person can type another price.
  const cabFare = way === "will_book" ? estimate.data?.estimated_fare : undefined;
  const suggested = cabFare ? Math.ceil(cabFare / (seats + 1) / 10) * 10 : null;
  const price = typedPrice ?? (suggested ? String(suggested) : "");

  const create = useMutation({
    mutationFn: (body: RideCreate) => apiPost<Ride>("/rides", body),
    onSuccess: (ride) => {
      qc.invalidateQueries({ queryKey: ["rides"] });
      toast.success("Ride published");
      router.replace(`/matches?ride=${ride.id}` as Href);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not publish the ride")),
  });

  const publish = () => {
    const wrong =
      !pickup ? "Choose where you start"
      : !destination ? "Choose where you are going"
      : arriving && number.trim().length < 2 ? `Type your ${kind} number`
      : !arriving && leaving.getTime() < Date.now() - 5 * 60_000 ? "This time is over. Choose a later time."
      : !(Number(price) > 0) ? "Type the price per seat"
      : null;
    if (wrong) return toast.error(wrong);
    create.mutate({
      owner_name: name,
      participation: way,
      mode: way === "own_car" ? "own_car" : way === "booked" ? cab : "undecided",
      pickup: pickup!,
      destination: destination!,
      departure_at: leaving.toISOString(),
      arrival: arriving ? { kind, number: number.trim().toUpperCase(), arrival_at: arrivalAt.toISOString(), source: live ? "live" : "manual", status: live } : null,
      women_only: isWoman && womenOnly,
      seats_total: seats,
      seat_price: Number(price),
      vehicle_type: way === "own_car" ? vehicle : null,
      booked_fare: null,
      estimated_fare: cabFare ?? null,
      // The price per seat is what counts. A server that is not updated yet still asks for this one.
      fuel_cost_per_km: way === "own_car" ? 8 : null,
      vehicle_note: note.trim() || null,
      vehicle_number: way === "own_car" ? vehicleNumber.trim() || null : null,
      preferences: { ...NEAR[near] },
      currency: "INR",
    });
  };

  if (blocker.data?.reason)
    return (
      <Screen testID="broadcast-screen">
        <Notice color={C.amber} testID="broadcast-blocked">{blocker.data.reason}</Notice>
        {blocker.data.ride_id ? <FinishRide rideId={blocker.data.ride_id} testID="publish-finish-ride" /> : null}
        <Btn label="Go to My rides" variant={blocker.data.ride_id ? "outline" : "primary"} onPress={() => router.push("/my-rides" as Href)} />
      </Screen>
    );

  const map = picking ? (
    <View style={{ gap: 6 }}>
      <MapView
        testID="broadcast-map"
        height={260}
        points={[...(pickup ? [{ point: pickup.point, color: C.sky, label: "From" }] : []), ...(destination ? [{ point: destination.point, color: C.emerald, label: "To" }] : [])]}
        lines={route.data ? [{ coords: route.data.geometry, color: C.sky, dashed: route.data.source === "estimate" }] : []}
        highlight
        onMapClick={(p) => mapPick.mutate(p)}
      />
      <Row style={{ justifyContent: "space-between" }}>
        <T v="small" color={C.amberText} style={{ flex: 1 }}>{mapPick.isPending ? "Identifying the spot…" : `Tap the map to set ${picking === "pickup" ? "From" : "To"}`}</T>
        <Btn testID="broadcast-map-close" label="Close map" variant="outline" onPress={() => setPicking(null)} />
      </Row>
    </View>
  ) : null;

  return (
    <Screen testID="broadcast-screen">
      <Part label="How are you going?">
        <Segments id="broadcast-way" options={WAYS} value={way} onChange={setWay} />
        {way === "own_car" ? <Segments id="broadcast-vehicle" options={[["car", "Car"], ["bike", "Bike"]] as const} value={vehicle} onChange={setVehicle} /> : null}
        {way === "booked" ? <Segments id="broadcast-provider" options={CAB_PROVIDERS.map((m) => [m, m === "other" ? "Other" : MODE_LABELS[m]] as const)} value={cab} onChange={setCab} /> : null}
        {way === "will_book" ? <T v="small" testID="broadcast-planned-note">Find people first, then book the cab together.</T> : null}
      </Part>

      <PlacePicker id="pickup" title="From" accent={C.sky} value={pickup} onChange={setPickup} pickingOnMap={picking === "pickup"} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} near={destination?.point} />
      {picking === "pickup" ? map : null}
      <PlacePicker id="destination" title="To" accent={C.emerald} value={destination} onChange={setDestination} pickingOnMap={picking === "destination"} onPickOnMap={() => setPicking(picking === "destination" ? null : "destination")} near={pickup?.point} />
      {picking === "destination" ? map : null}
      {route.data ? <T v="small" testID="broadcast-route-summary">{`${formatKm(route.data.distance_km)}, about ${howLong(driveMinutes(route.data.distance_km, leaving, route.data.duration_min) * 60_000)} with traffic`}</T> : null}

      <Part label="When do you leave?">
        {arriving ? (
          <Notice color={C.sky} testID="broadcast-after-landing">{`${exit} minutes after your ${kind} arrives: ${formatDeparture(leaving.toISOString())}`}</Notice>
        ) : (
          <>
            <Segments id="broadcast-day" options={DAYS} value={day} onChange={setDay} />
            <DateTimeField testID="broadcast-departure-input" label={day === "other" ? "Day and time" : "Time"} value={time} onChange={setTime} timeOnly={day !== "other"} />
          </>
        )}
      </Part>

      <Row gap={12} style={{ alignItems: "flex-start" }}>
        <Part label="Seats free" style={{ flex: 1 }}>
          <Row style={[styles.inputWrap, { justifyContent: "space-between" }]}>
            <Pressable testID="broadcast-seats-decrement" accessibilityRole="button" accessibilityLabel="Fewer seats" disabled={seats <= 1} onPress={() => setSeats(seats - 1)} style={{ width: 44, height: 46, alignItems: "center", justifyContent: "center", opacity: seats <= 1 ? 0.3 : 1 }}><Feather name="minus" size={18} color={C.text} /></Pressable>
            <T v="h2" testID="broadcast-seats-value">{String(seats)}</T>
            <Pressable testID="broadcast-seats-increment" accessibilityRole="button" accessibilityLabel="More seats" disabled={seats >= maxSeats} onPress={() => setSeats(seats + 1)} style={{ width: 44, height: 46, alignItems: "center", justifyContent: "center", opacity: seats >= maxSeats ? 0.3 : 1 }}><Feather name="plus" size={18} color={C.text} /></Pressable>
          </Row>
        </Part>
        <Part label="Price per seat" style={{ flex: 1 }}>
          <View style={[styles.inputWrap, { paddingLeft: 14 }]}>
            <T>₹</T>
            <TextInput testID="broadcast-seat-price-input" accessibilityLabel="Price per seat in rupees" keyboardType="number-pad" maxLength={6} value={price} onChangeText={(t) => setTypedPrice(t.replace(/\D/g, ""))} style={[styles.input, { minHeight: 46, paddingHorizontal: 8, fontFamily: F.bold }]} />
          </View>
        </Part>
      </Row>
      {suggested && cabFare ? <T v="small" testID="broadcast-suggested">{`A cab here is about ${formatMoney(cabFare)}. Shared by ${seats + 1} people it is ${formatMoney(suggested)} each. You can change it.`}</T> : null}

      <Pressable testID="broadcast-more" accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16 }}>
        <T v="h3" style={{ flex: 1 }}>More options</T>
        <T v="small">{more ? "Hide" : "Note, women only"}</T>
        <Feather name={more ? "chevron-up" : "chevron-down"} size={18} color={C.muted} />
      </Pressable>
      {more ? (
        <View style={{ gap: 16 }} testID="broadcast-more-options">
          {way === "own_car" ? (
            <Part label="Vehicle number">
              <Field testID="broadcast-vehicle-number-input" value={vehicleNumber} autoCapitalize="characters" onChangeText={(t) => setVehicleNumber(t.toUpperCase())} maxLength={15} placeholder="MH 12 AB 1234" />
              <T v="small">Only a confirmed rider sees it.</T>
            </Part>
          ) : null}
          <Part label="Note for riders"><Field testID="broadcast-vehicle-note-input" value={note} onChangeText={setNote} maxLength={120} placeholder="White Swift, meet at Gate 4" /></Part>
          <Rows>
            {isWoman ? (
              <Switch id="women-only-toggle" title="Women-only ride" text="Only women can see it" on={womenOnly} onChange={setWomenOnly} />
            ) : (
              <Pressable testID="women-only-profile-link" accessibilityRole="button" onPress={() => router.push("/profile" as Href)} style={{ paddingHorizontal: 16, paddingVertical: 12 }}><T v="h3">Women-only ride</T><T v="small">For women. Choose "Woman" in Profile to use it.</T></Pressable>
            )}
            <View style={{ borderTopWidth: 1, borderTopColor: C.border }}>
              <Switch id="arrival-mode-toggle" title="I arrive by flight or train" text="Add the number and time" on={arriving} onChange={setArriving} />
              {arriving ? (
                <View style={{ gap: 14, paddingHorizontal: 16, paddingBottom: 16 }}>
                  <Segments id="arrival-kind" options={[["flight", "Flight"], ["train", "Train"]] as const} value={kind} onChange={(k) => { setKind(k); setLive(null); }} />
                  <Part label={kind === "flight" ? "Flight number" : "Train number"}><Field testID="arrival-number-input" value={number} autoCapitalize="characters" onChangeText={(t) => { setNumber(t); setLive(null); }} placeholder={kind === "flight" ? "6E 2134" : "12628"} maxLength={12} /></Part>
                  <DateTimeField testID="arrival-time-input" label="Arrives at" value={arrivalAt} onChange={(d) => { setArrivalAt(d); setLive(null); }} />
                  {kind === "flight" ? <Btn testID="arrival-live-lookup-button" label="Find the landing time" icon="send" variant="outline" loading={flight.isPending} disabled={number.trim().length < 2} onPress={() => flight.mutate()} /> : null}
                  {live ? <T v="small" color={C.emeraldText} testID="arrival-live-badge">{`Flight status: ${live}`}</T> : null}
                  <Part label="Minutes to come out"><Segments id="arrival-exit" options={EXIT_MINUTES.map((m) => [m, m] as const)} value={exit} onChange={setExit} /></Part>
                  <T v="small">People see your ride after you arrive.</T>
                </View>
              ) : null}
            </View>
          </Rows>
          <Part label="Show me people starting"><Segments id="broadcast-near" options={HOW_NEAR} value={near} onChange={setNear} /></Part>
        </View>
      ) : null}

      <Btn testID="broadcast-submit-button" big variant="success" loading={create.isPending} label="Publish ride" onPress={publish} />
    </Screen>
  );
}
