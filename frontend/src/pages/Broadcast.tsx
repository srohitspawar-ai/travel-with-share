import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { CalendarClock, Car, CarTaxiFront, Check, ChevronDown, Loader2, Plane, UserPlus, Radio, TrainFront } from "lucide-react";
import { Button } from "@/components/ui/button";
import FinishRide from "@/components/FinishRide";
import { howLong } from "@/components/RideTime";
import { driveMinutes } from "@/lib/traffic";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import MapView from "@/components/MapView";
import PlacePicker, { resultToPlace, reversePlace } from "@/components/PlacePicker";
import MatchSettings, { DEFAULT_MATCH_SETTINGS } from "@/components/MatchSettings";
import { useProfile } from "@/components/ProfileCard";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CAB_PROVIDERS, currencySymbol, errorMessage, formatKm, formatMoney, MODE_LABELS, PARTICIPATION, toLocalInputValue } from "@/lib/format";
import type { ArrivalInfo, FareEstimate, FlightStatus, GeoPoint, Participation, Place, Ride, RideCreate, RideMode, RouteInfo, VehicleType } from "@/lib/types";

const PARTICIPATIONS: Participation[] = ["will_book", "booked", "own_car"];
const EXIT_BUFFERS = [15, 30, 45, 60];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <h2 className="font-heading text-sm font-bold tracking-wide text-slate-300 uppercase">{title}</h2>
      {children}
    </section>
  );
}

const PARTICIPATION_ICONS = {
  will_book: { Icon: CalendarClock, style: "bg-amber-500/15 text-amber-300" },
  booked: { Icon: CarTaxiFront, style: "bg-sky-500/15 text-sky-300" },
  join: { Icon: UserPlus, style: "bg-fuchsia-500/15 text-fuchsia-300" },
  own_car: { Icon: Car, style: "bg-emerald-500/15 text-emerald-300" },
};

function ParticipationIcon({ p }: { p: Participation }) {
  const { Icon, style } = PARTICIPATION_ICONS[p];
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", style)}>
      <Icon className="size-5" />
    </span>
  );
}

function Collapsible({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="font-heading block text-sm font-bold tracking-wide text-slate-300 uppercase">{title}</span>
          <span className="text-[11px] text-slate-400">{note}</span>
        </span>
        <ChevronDown className="size-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

function Chips<T extends string | number>({ id, options, value, onChange, label }: { id: string; options: T[]; value: T; onChange: (v: T) => void; label: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          data-testid={`${id}-${o}`}
          onClick={() => onChange(o)}
          className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", value === o ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400 hover:text-slate-200")}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

export default function Broadcast() {
  const { user } = useUser();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const blocker = useQuery({ queryKey: ["rides", "blocker"], queryFn: () => apiGet<{ reason: string | null; ride_id?: string | null }>("/rides/blocker") });
  const [name, setName] = useState(user?.firstName || user?.fullName || user?.primaryEmailAddress?.emailAddress.split("@")[0] || "");
  const [params] = useSearchParams();
  const initialP = (params.get("as") as Participation | null) ?? "will_book";
  const [participation, setParticipation] = useState<Participation>(PARTICIPATIONS.includes(initialP) ? initialP : "will_book");
  const [mode, setMode] = useState<RideMode>("undecided");
  const [estimatedFare, setEstimatedFare] = useState<string>("");
  const [estimateEdited, setEstimateEdited] = useState(false);
  const [ratePerKm, setRatePerKm] = useState<string>("");
  const [pickup, setPickup] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [picking, setPicking] = useState<"pickup" | "destination" | null>(null);
  const [departure, setDeparture] = useState(() => toLocalInputValue(new Date(Date.now() + 30 * 60_000)));
  const [seats, setSeats] = useState(2);
  const [vehicle, setVehicle] = useState<VehicleType>("car");
  const maxSeats = participation === "own_car" && vehicle === "bike" ? 1 : 6;
  const [bookedFare, setBookedFare] = useState<string>("");
  const [seatPrice, setSeatPrice] = useState<string>("");
  const [fuelCost, setFuelCost] = useState<string>("8");
  const [vehicleNote, setVehicleNote] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [destRadius, setDestRadius] = useState<number>(DEFAULT_MATCH_SETTINGS.dest_radius_m);
  const [pickupRadius, setPickupRadius] = useState<number>(DEFAULT_MATCH_SETTINGS.pickup_radius_m);
  const [maxDetour, setMaxDetour] = useState<number>(DEFAULT_MATCH_SETTINGS.max_detour_km);
  const [windowMin, setWindowMin] = useState<number>(DEFAULT_MATCH_SETTINGS.time_window_min);
  // Airport / station arrival mode
  const [arrivalOn, setArrivalOn] = useState(false);
  const [arrivalKind, setArrivalKind] = useState<ArrivalInfo["kind"]>("flight");
  const [arrivalNumber, setArrivalNumber] = useState("");
  const [arrivalAt, setArrivalAt] = useState(() => toLocalInputValue(new Date(Date.now() + 2 * 3600_000)));
  const [arrivalSource, setArrivalSource] = useState<ArrivalInfo["source"]>("manual");
  const [arrivalStatus, setArrivalStatus] = useState<string | null>(null);
  const [exitBuffer, setExitBuffer] = useState(30);
  const profile = useProfile();
  const isWoman = profile.data?.gender === "female";
  const [womenOnly, setWomenOnly] = useState(false);

  const showMap = useCallback((el: HTMLDivElement | null) => el?.scrollIntoView({ block: "nearest" }), []);

  const live = useMutation({
    mutationFn: () => apiGet<FlightStatus>(`/travel/flight-status?flight=${encodeURIComponent(arrivalNumber.trim())}&date=${arrivalAt.slice(0, 10)}`),
    onSuccess: (f) => {
      if (f.arrival_at) setArrivalAt(toLocalInputValue(new Date(f.arrival_at)));
      setArrivalSource("live");
      setArrivalStatus(f.status);
      if (f.lat != null && f.lng != null && f.airport_name)
        setPickup({ label: `${f.airport_name}${f.airport_iata ? ` (${f.airport_iata})` : ""}`, place_type: "airport", point: { lat: f.lat, lng: f.lng } });
      toast.success(`${f.flight_number}: ${f.status ?? "found"} — arrival time and airport filled in`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not fetch live flight status")),
  });

  const route = useQuery({
    queryKey: ["route-preview", pickup?.point, destination?.point],
    queryFn: () =>
      apiGet<RouteInfo>(`/geo/route?from_lat=${pickup!.point.lat}&from_lng=${pickup!.point.lng}&to_lat=${destination!.point.lat}&to_lng=${destination!.point.lng}`),
    enabled: !!pickup && !!destination,
  });

  const estimate = useQuery({
    queryKey: ["fare-estimate", route.data?.distance_km, route.data?.duration_min, mode, ratePerKm],
    queryFn: () =>
      apiGet<FareEstimate>(
        `/fare/estimate?distance_km=${route.data!.distance_km}&duration_min=${route.data!.duration_min}&provider=${mode === "none" || mode === "own_car" ? "undecided" : mode}${ratePerKm && Number(ratePerKm) >= 0 ? `&rate_per_km=${Number(ratePerKm)}` : ""}`,
      ),
    enabled: participation === "will_book" && !!route.data,
  });
  useEffect(() => {
    if (estimate.data && !estimateEdited) setEstimatedFare(String(estimate.data.estimated_fare));
  }, [estimate.data, estimateEdited]);

  const chooseParticipation = (p: Participation) => {
    setParticipation(p);
    setMode(p === "own_car" ? "own_car" : p === "join" ? "none" : p === "booked" ? (CAB_PROVIDERS.includes(mode) ? mode : "uber") : CAB_PROVIDERS.includes(mode) ? mode : "undecided");
    if (p === "join" || (p === "own_car" && vehicle === "bike")) setSeats(1);
  };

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
      navigate(`/matches?ride=${ride.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not broadcast the ride")),
  });

  const sym = currencySymbol("INR");

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!name.trim()) p.push("your display name");
    if (!pickup) p.push("a pickup point");
    if (!destination) p.push("a destination");
    if (!arrivalOn && !departure) p.push("a departure time");
    if (arrivalOn && arrivalNumber.trim().length < 2) p.push(`the ${arrivalKind} number`);
    if (arrivalOn && !arrivalAt) p.push("the arrival time");
    if (participation === "booked" && !(Number(bookedFare) > 0)) p.push("the booked fare");
    if (participation !== "join" && !(Number(seatPrice) > 0)) p.push("the price per seat");
    if (participation === "will_book" && !(Number(estimatedFare) > 0)) p.push("the estimated fare");
    if (participation === "own_car" && !(Number(fuelCost) > 0)) p.push("fuel cost per km");
    return p;
  }, [name, pickup, destination, departure, participation, seatPrice, bookedFare, estimatedFare, fuelCost, arrivalOn, arrivalNumber, arrivalKind, arrivalAt]);

  const submit = () => {
    if (problems.length) return toast.error(`Please add ${problems.join(", ")}`);
    create.mutate({
      owner_name: name.trim(),
      participation,
      mode,
      pickup: pickup!,
      destination: destination!,
      departure_at: arrivalOn ? new Date(new Date(arrivalAt).getTime() + exitBuffer * 60_000).toISOString() : new Date(departure).toISOString(),
      arrival: arrivalOn
        ? { kind: arrivalKind, number: arrivalNumber.trim().toUpperCase(), arrival_at: new Date(arrivalAt).toISOString(), source: arrivalSource, status: arrivalStatus }
        : null,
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

  const points = [
    ...(pickup ? [{ point: pickup.point, color: "#0EA5E9", label: "Pickup" }] : []),
    ...(destination ? [{ point: destination.point, color: "#10B981", label: "Destination" }] : []),
  ];

  if (blocker.data?.reason)
    return (
      <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5" data-testid="broadcast-blocked">
        <h1 className="font-heading text-xl font-bold text-white">Finish your current ride first</h1>
        <p className="text-sm text-amber-100">{blocker.data.reason}</p>
        {blocker.data.ride_id && <FinishRide rideId={blocker.data.ride_id} testId="publish-finish-ride" />}
        <Link to="/my-rides" className={`flex h-12 items-center justify-center rounded-xl font-semibold text-white ${blocker.data.ride_id ? "border border-slate-600 hover:bg-slate-800" : "bg-sky-500 hover:bg-sky-400"}`}>Go to My rides</Link>
      </div>
    );

  return (
    <div className="space-y-4" data-testid="broadcast-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">Where are you going?</h1>
        <p className="text-sm text-slate-400">Broadcast your journey — let's travel together and share the fare!</p>
      </div>

      <Section title="How are you travelling?">
        <DropdownMenu>
          <DropdownMenuTrigger data-testid="broadcast-participation-select" className="flex w-full items-center gap-3 rounded-xl border border-sky-500/60 bg-gradient-to-r from-sky-500/20 to-emerald-500/10 p-3 text-left transition-colors hover:border-sky-400">
            <ParticipationIcon p={participation} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">{PARTICIPATION[participation].title}</span>
              <span className="block text-[11px] text-slate-400">{PARTICIPATION[participation].short}</span>
            </span>
            <ChevronDown className="size-5 shrink-0 text-sky-300" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="z-[600] p-1.5">
            {PARTICIPATIONS.map((p) => (
              <DropdownMenuItem key={p} data-testid={`broadcast-participation-${p}`} onClick={() => chooseParticipation(p)} className="gap-3 rounded-lg p-2.5">
                <ParticipationIcon p={p} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{PARTICIPATION[p].title}</span>
                  <span className="block text-[11px] text-slate-400">{PARTICIPATION[p].short}</span>
                </span>
                {participation === p && <Check className="size-4 text-sky-400" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {participation === "own_car" && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-200">What are you driving?</p>
            <Chips id="broadcast-vehicle" options={["car", "bike"] as VehicleType[]} value={vehicle} onChange={(v) => { setVehicle(v); if (v === "bike") setSeats(1); }} label={(v) => (v === "car" ? "Car" : "Bike · 1 seat")} />
          </div>
        )}
        {(participation === "will_book" || participation === "booked") && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-200">{participation === "booked" ? "Which cab did you book?" : "Which cab will you book?"}</p>
            <Chips
              id="broadcast-provider"
              options={participation === "booked" ? CAB_PROVIDERS : [...CAB_PROVIDERS, "undecided" as RideMode]}
              value={mode}
              onChange={setMode}
              label={(m) => (m === "undecided" ? "Not decided" : MODE_LABELS[m])}
            />
          </div>
        )}
        {participation === "will_book" && (
          <p data-testid="broadcast-planned-note" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            Your ride will show as <b>Planned — not booked yet</b>. Find co-travellers first, agree who books, then book in the cab app and mark it as booked.
          </p>
        )}
        {participation === "booked" && <p className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs text-sky-200">{APP_NOTE}</p>}
      </Section>

      <Section title="Route">
        <PlacePicker id="pickup" title="Pickup" accent="#0EA5E9" value={pickup} onChange={setPickup} pickingOnMap={picking === "pickup"} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} near={destination?.point} />
        <PlacePicker id="destination" title="Destination" accent="#10B981" value={destination} onChange={setDestination} pickingOnMap={picking === "destination"} onPickOnMap={() => setPicking(picking === "destination" ? null : "destination")} near={pickup?.point} />
        {picking && (
          <div ref={showMap} className="scroll-mb-24 space-y-1.5">
            <MapView
              testId="broadcast-map"
              className="h-72 ring-2 ring-amber-500"
              points={points}
              circles={[
                ...(pickup ? [{ center: pickup.point, radius_m: pickupRadius, color: "#0EA5E9" }] : []),
                ...(destination ? [{ center: destination.point, radius_m: destRadius, color: "#10B981" }] : []),
              ]}
              lines={route.data ? [{ coords: route.data.geometry, color: "#0EA5E9", dashed: route.data.source === "estimate" }] : []}
              onMapClick={(p) => mapPick.mutate(p)}
            />
            <div className="flex items-center justify-between gap-2 text-xs text-amber-300">
              <span>{mapPick.isPending ? "Identifying the spot…" : `Tap the map to set the ${picking}`}</span>
              <button type="button" data-testid="broadcast-map-close" onClick={() => setPicking(null)} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:text-white">Close map</button>
            </div>
          </div>
        )}
        {route.data && (
          <p data-testid="broadcast-route-summary" className="text-xs text-slate-400">
            {formatKm(route.data.distance_km)} · about {howLong(driveMinutes(route.data.distance_km, new Date(arrivalOn || !departure ? Date.now() : departure), route.data.duration_min) * 60_000)} with traffic{route.data.source === "estimate" ? " (estimated distance)" : ""}
          </p>
        )}
      </Section>

      <Collapsible title="Arriving by flight or train?" note={arrivalOn ? "Arrival mode is on" : "Optional"}>
        <button
          type="button"
          data-testid="arrival-mode-toggle"
          aria-pressed={arrivalOn}
          onClick={() => setArrivalOn(!arrivalOn)}
          className={cn("flex min-h-12 w-full items-center justify-between rounded-xl border px-3 text-left text-sm transition-colors", arrivalOn ? "border-indigo-500 bg-indigo-500/15 text-indigo-100" : "border-slate-700 text-slate-300")}
        >
          <span>
            <span className="font-semibold">Airport / station arrival mode</span>
            <span className="block text-[11px] text-slate-400">Post now — your ride broadcasts automatically when you land</span>
          </span>
          <span className={cn("h-6 w-10 rounded-full p-0.5 transition-colors", arrivalOn ? "bg-indigo-500" : "bg-slate-700")}>
            <span className={cn("block size-5 rounded-full bg-white transition-transform", arrivalOn && "translate-x-4")} />
          </span>
        </button>
        {arrivalOn && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(["flight", "train"] as const).map((k) => (
                <button key={k} type="button" data-testid={`arrival-kind-${k}`} onClick={() => { setArrivalKind(k); setArrivalSource("manual"); }} className={cn("flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm transition-colors", arrivalKind === k ? "border-indigo-500 bg-indigo-500/15 text-indigo-100" : "border-slate-700 text-slate-300")}>
                  {k === "flight" ? <Plane className="size-4" /> : <TrainFront className="size-4" />} {k === "flight" ? "Flight" : "Train"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="arrival-number" className="text-xs text-slate-400">{arrivalKind === "flight" ? "Flight number" : "Train number"}</Label>
                <Input id="arrival-number" data-testid="arrival-number-input" value={arrivalNumber} onChange={(e) => { setArrivalNumber(e.target.value); setArrivalSource("manual"); }} placeholder={arrivalKind === "flight" ? "6E 2134" : "12628"} maxLength={12} className="h-11 border-slate-700 bg-slate-900 font-mono uppercase" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="arrival-at" className="text-xs text-slate-400">Arrival time</Label>
                <Input id="arrival-at" data-testid="arrival-time-input" type="datetime-local" value={arrivalAt} onChange={(e) => { setArrivalAt(e.target.value); setArrivalSource("manual"); }} className="h-11 border-slate-700 bg-slate-900 [color-scheme:dark]" />
              </div>
            </div>
            {arrivalKind === "flight" && (
              <Button type="button" variant="outline" data-testid="arrival-live-lookup-button" disabled={live.isPending || arrivalNumber.trim().length < 2} onClick={() => live.mutate()} className="w-full border-indigo-500/50 text-indigo-200">
                {live.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plane className="size-4" />} Get live arrival time & airport
              </Button>
            )}
            {arrivalSource === "live" && <p data-testid="arrival-live-badge" className="text-xs text-emerald-300">Live status: {arrivalStatus ?? "found"}</p>}
            {arrivalKind === "train" && <p className="text-xs text-slate-400">Train times are entered manually — there is no public live-status feed for Indian Railways.</p>}
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-200">Time to exit after arrival</p>
              <Chips id="arrival-exit" options={EXIT_BUFFERS} value={exitBuffer} onChange={setExitBuffer} label={(v) => `${v} min`} />
            </div>
          </div>
        )}
      </Collapsible>

      <Section title="When & who">
        <div className="grid grid-cols-2 gap-3">
          <div className={cn("col-span-2 space-y-1", arrivalOn && "hidden")}>
            <Label htmlFor="departure" className="text-xs text-slate-400">Departure</Label>
            <Input id="departure" data-testid="broadcast-departure-input" type="datetime-local" value={departure} onChange={(e) => setDeparture(e.target.value)} className="h-11 border-slate-700 bg-slate-900 [color-scheme:dark]" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="name" className="text-xs text-slate-400">Your display name</Label>
            <Input id="name" data-testid="broadcast-name-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="h-11 border-slate-700 bg-slate-900" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-400">Seats to share</Label>
            <div className="flex h-11 items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-2">
              <button type="button" data-testid="broadcast-seats-decrement" onClick={() => setSeats(Math.max(1, seats - 1))} className="size-8 rounded-md text-lg text-slate-300 hover:bg-slate-800">−</button>
              <span data-testid="broadcast-seats-value" className="font-mono">{Math.min(seats, maxSeats)}</span>
              <button type="button" data-testid="broadcast-seats-increment" disabled={seats >= maxSeats} onClick={() => setSeats(Math.min(maxSeats, seats + 1))} className="size-8 rounded-md text-lg text-slate-300 hover:bg-slate-800">+</button>
            </div>
          </div>
          {participation !== "join" && (
            <div className="space-y-1">
              <Label htmlFor="seat-price" className="text-xs text-emerald-300">Price per seat ({sym})</Label>
              <Input id="seat-price" data-testid="broadcast-seat-price-input" type="number" min={1} inputMode="decimal" value={seatPrice} onChange={(e) => setSeatPrice(e.target.value)} placeholder="Each rider pays" className="h-11 border-emerald-500/50 bg-slate-900 font-mono" />
            </div>
          )}
          {participation === "booked" && (
            <div className="space-y-1">
              <Label htmlFor="booked-fare" className="text-xs text-slate-400">Booked fare ({sym})</Label>
              <Input id="booked-fare" data-testid="broadcast-booked-fare-input" type="number" min={0} inputMode="decimal" value={bookedFare} onChange={(e) => setBookedFare(e.target.value)} placeholder="As shown in the app" className="h-11 border-slate-700 bg-slate-900 font-mono" />
            </div>
          )}
          {participation === "own_car" && (
            <div className="space-y-1">
              <Label htmlFor="fuel-cost" className="text-xs text-slate-400">Fuel cost ({sym}/km)</Label>
              <Input id="fuel-cost" data-testid="broadcast-fuel-cost-input" type="number" min={0} step={0.5} inputMode="decimal" value={fuelCost} onChange={(e) => setFuelCost(e.target.value)} className="h-11 border-slate-700 bg-slate-900 font-mono" />
            </div>
          )}
          {participation === "will_book" && (
            <div className="col-span-2 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="estimated-fare" className="text-xs text-amber-200">Estimated fare ({sym})</Label>
                  <Input id="estimated-fare" data-testid="broadcast-estimated-fare-input" type="number" min={0} inputMode="decimal" value={estimatedFare} onChange={(e) => { setEstimatedFare(e.target.value); setEstimateEdited(true); }} placeholder="Choose route first" className="h-11 border-slate-700 bg-slate-900 font-mono" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="rate-per-km" className="text-xs text-amber-200">Rate ({sym}/km)</Label>
                  <Input id="rate-per-km" data-testid="broadcast-rate-input" type="number" min={0} step={0.5} inputMode="decimal" value={ratePerKm || (estimate.data ? String(estimate.data.rate_per_km) : "")} onChange={(e) => { setRatePerKm(e.target.value); setEstimateEdited(false); }} className="h-11 border-slate-700 bg-slate-900 font-mono" />
                </div>
              </div>
              <p data-testid="broadcast-estimate-note" className="text-[11px] text-amber-200/80">
                {estimate.data
                  ? `Suggested ${formatMoney(estimate.data.estimated_fare)} = ${formatMoney(estimate.data.base_fare)} base + ${formatMoney(estimate.data.rate_per_km)}/km × ${estimate.data.distance_km} km + ${formatMoney(estimate.data.rate_per_min)}/min. ${estimate.data.note}`
                  : "Pick pickup and destination to get a suggested estimate — you can edit it."}
              </p>
            </div>
          )}
          {participation === "own_car" && (
            <div className="space-y-1">
              <Label htmlFor="vehicle-number" className="text-xs text-slate-400">Vehicle number (optional)</Label>
              <Input id="vehicle-number" data-testid="broadcast-vehicle-number-input" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())} maxLength={15} placeholder="MH 12 AB 1234" className="h-11 border-slate-700 bg-slate-900" />
              <p className="text-[11px] text-slate-500">Only a confirmed rider sees it.</p>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="vehicle-note" className="text-xs text-slate-400">Vehicle / note (optional)</Label>
            <Input id="vehicle-note" data-testid="broadcast-vehicle-note-input" value={vehicleNote} onChange={(e) => setVehicleNote(e.target.value)} maxLength={120} placeholder="White Swift, Gate 4" className="h-11 border-slate-700 bg-slate-900" />
          </div>
        </div>
      </Section>

      <Section title="Who should match">
        <div data-testid="women-only-section" className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-3">
          {isWoman ? (
            <button type="button" data-testid="women-only-toggle" aria-pressed={womenOnly} onClick={() => setWomenOnly(!womenOnly)} className="flex w-full items-center justify-between text-left text-sm text-fuchsia-100">
              <span><b>Women-only ride</b><span className="block text-[11px] text-fuchsia-200/70">Only women travellers can see and join</span></span>
              <span className={cn("h-6 w-10 rounded-full p-0.5 transition-colors", womenOnly ? "bg-fuchsia-500" : "bg-slate-700")}><span className={cn("block size-5 rounded-full bg-white transition-transform", womenOnly && "translate-x-4")} /></span>
            </button>
          ) : (
            <p className="text-xs text-fuchsia-200/80">Women-only rides: set "Woman" in <Link to="/my-rides" data-testid="women-only-profile-link" className="underline">My rides → profile</Link> to offer or join them.</p>
          )}
        </div>
      </Section>

      <Section title="How far to search">
        <MatchSettings
          id="broadcast"
          value={{ dest_radius_m: destRadius, pickup_radius_m: pickupRadius, max_detour_km: maxDetour, time_window_min: windowMin }}
          onChange={(v) => {
            setDestRadius(v.dest_radius_m);
            setPickupRadius(v.pickup_radius_m);
            setMaxDetour(v.max_detour_km);
            setWindowMin(v.time_window_min);
          }}
        />
      </Section>

      <Button data-testid="broadcast-submit-button" onClick={submit} disabled={create.isPending} className="h-12 w-full rounded-xl bg-sky-500 text-base font-semibold text-white hover:bg-sky-400">
        {create.isPending ? <Loader2 className="size-5 animate-spin" /> : <Radio className="size-5" />}
        Broadcast — who wants to join me?
      </Button>
    </div>
  );
}

const APP_NOTE =
  "Book your Ola / Uber / Rapido in their own app as usual, then enter the fare shown there. TRAVEL WITH SHARE does not connect to those apps — there is no live booking data.";
