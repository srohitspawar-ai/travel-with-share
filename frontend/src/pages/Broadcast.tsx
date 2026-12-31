import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { ChevronDown, Loader2, Plane } from "lucide-react";
import FinishRide from "@/components/FinishRide";
import MapView from "@/components/MapView";
import { PRESETS } from "@/components/MatchSettings";
import PlacePicker, { resultToPlace, reversePlace } from "@/components/PlacePicker";
import { useProfile } from "@/components/ProfileCard";
import { howLong } from "@/components/RideTime";
import Segments from "@/components/Segments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { CAB_PROVIDERS, errorMessage, formatDeparture, formatKm, formatMoney, MODE_LABELS, toLocalInputValue } from "@/lib/format";
import { driveMinutes } from "@/lib/traffic";
import type { ArrivalInfo, FareEstimate, FlightStatus, GeoPoint, Place, Ride, RideCreate, RideMode, RouteInfo, VehicleType } from "@/lib/types";
import { cn } from "@/lib/utils";

type Way = "own_car" | "booked" | "will_book";
type Day = "today" | "tomorrow" | "other";
const WAYS = [["own_car", "My car or bike"], ["booked", "Cab, booked"], ["will_book", "I will book"]] as const;
const DAYS = [["today", "Today"], ["tomorrow", "Tomorrow"], ["other", "Other day"]] as const;
const HOW_NEAR = [["Nearby", "Very near"], ["Balanced", "Near"], ["Flexible", "Far too"]] as const;
const EXIT_MINUTES = ["15", "30", "45", "60"] as const;
const box = "h-12 rounded-xl border-slate-700 bg-slate-900 text-base text-white";

function Part({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  const Tag = htmlFor ? "label" : "p";
  return (
    <div className="min-w-0 space-y-2">
      <Tag htmlFor={htmlFor} className="block text-sm font-semibold text-slate-100">{label}</Tag>
      {children}
    </div>
  );
}

function Switch({ id, title, text, on, onChange }: { id: string; title: string; text: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={id} onClick={() => onChange(!on)} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2.5 text-left">
      <span><span className="block font-semibold text-white">{title}</span><span className="block text-sm text-slate-400">{text}</span></span>
      <span className={cn("h-7 w-12 shrink-0 rounded-full p-1 transition-colors", on ? "bg-emerald-500" : "bg-slate-600")}><span className={cn("block size-5 rounded-full bg-white transition-transform", on && "translate-x-5")} /></span>
    </button>
  );
}

export default function Broadcast() {
  const { user } = useUser();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  // "Publish my own ride" on Find a ride brings the places along.
  const given = useLocation().state as { from?: Place; to?: Place } | null;
  const blocker = useQuery({ queryKey: ["rides", "blocker"], queryFn: () => apiGet<{ reason: string | null; ride_id?: string | null }>("/rides/blocker") });
  const profile = useProfile();
  const isWoman = profile.data?.gender === "female";
  const name = user?.firstName || user?.fullName || user?.primaryEmailAddress?.emailAddress.split("@")[0] || "Traveller";

  const asked = params.get("as") as Way | null;
  const [way, setWay] = useState<Way>(WAYS.some(([w]) => w === asked) ? asked! : "own_car");
  const [vehicle, setVehicle] = useState<VehicleType>("car");
  const [cab, setCab] = useState<RideMode>("uber");
  const [pickup, setPickup] = useState<Place | null>(given?.from ?? null);
  const [destination, setDestination] = useState<Place | null>(given?.to ?? null);
  const [picking, setPicking] = useState<"pickup" | "destination" | null>(null);
  const [first] = useState(() => toLocalInputValue(new Date(Date.now() + 30 * 60_000)));
  const [day, setDay] = useState<Day>(() => (first.slice(0, 10) === toLocalInputValue(new Date()).slice(0, 10) ? "today" : "tomorrow"));
  const [date, setDate] = useState("");
  const [time, setTime] = useState(first.slice(11));
  const [seatsWanted, setSeats] = useState(2);
  const [typedPrice, setTypedPrice] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [note, setNote] = useState("");
  const [womenOnly, setWomenOnly] = useState(false);
  const [near, setNear] = useState<(typeof HOW_NEAR)[number][0]>("Balanced");
  // Arriving by flight or train: the ride is shown only after landing.
  const [arriving, setArriving] = useState(false);
  const [kind, setKind] = useState<ArrivalInfo["kind"]>("flight");
  const [number, setNumber] = useState("");
  const [arrivalAt, setArrivalAt] = useState(() => toLocalInputValue(new Date(Date.now() + 2 * 3600_000)));
  const [live, setLive] = useState<string | null>(null);
  const [exit, setExit] = useState<(typeof EXIT_MINUTES)[number]>("30");

  const maxSeats = way === "own_car" && vehicle === "bike" ? 1 : 6;
  const seats = Math.min(seatsWanted, maxSeats);

  const leave = (): Date | null => {
    if (arriving) return arrivalAt ? new Date(new Date(arrivalAt).getTime() + Number(exit) * 60_000) : null;
    if (!time || (day === "other" && !date)) return null;
    const d = day === "other" ? new Date(`${date}T00:00`) : new Date();
    if (day === "tomorrow") d.setDate(d.getDate() + 1);
    d.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)), 0, 0);
    return d;
  };
  const leaving = leave();

  const showMap = useCallback((el: HTMLDivElement | null) => el?.scrollIntoView({ block: "nearest" }), []);
  const mapPick = useMutation({
    mutationFn: (p: GeoPoint) => reversePlace(p),
    onSuccess: (r, p) => {
      (picking === "pickup" ? setPickup : setDestination)(resultToPlace({ ...r, lat: p.lat, lng: p.lng }));
      setPicking(null);
    },
    onError: () => toast.error("Could not identify that spot — try again"),
  });

  const flight = useMutation({
    mutationFn: () => apiGet<FlightStatus>(`/travel/flight-status?flight=${encodeURIComponent(number.trim())}&date=${arrivalAt.slice(0, 10)}`),
    onSuccess: (f) => {
      if (f.arrival_at) setArrivalAt(toLocalInputValue(new Date(f.arrival_at)));
      setLive(f.status ?? "Found");
      if (f.lat != null && f.lng != null && f.airport_name)
        setPickup({ label: `${f.airport_name}${f.airport_iata ? ` (${f.airport_iata})` : ""}`, place_type: "airport", point: { lat: f.lat, lng: f.lng } });
      toast.success("Landing time and airport are filled in");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not find this flight. Type the time yourself.")),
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
      navigate(`/matches?ride=${ride.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not publish the ride")),
  });

  const publish = () => {
    const wrong =
      !pickup ? "Choose where you start"
      : !destination ? "Choose where you are going"
      : arriving && number.trim().length < 2 ? `Type your ${kind} number`
      : !leaving ? (arriving ? "Choose when you arrive" : day === "other" && !date ? "Choose the day" : "Choose the time")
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
      departure_at: leaving!.toISOString(),
      arrival: arriving ? { kind, number: number.trim().toUpperCase(), arrival_at: new Date(arrivalAt).toISOString(), source: live ? "live" : "manual", status: live } : null,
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
      preferences: { ...PRESETS.find((p) => p.name === near)!.values },
      currency: "INR",
    });
  };

  if (blocker.data?.reason)
    return (
      <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5" data-testid="broadcast-blocked">
        <h1 className="font-heading text-xl font-bold text-white">Finish your current ride first</h1>
        <p className="text-sm text-amber-100">{blocker.data.reason}</p>
        {blocker.data.ride_id && <FinishRide rideId={blocker.data.ride_id} testId="publish-finish-ride" />}
        <Link to="/my-rides" className={`flex h-12 items-center justify-center rounded-xl font-semibold text-white ${blocker.data.ride_id ? "border border-slate-600 hover:bg-slate-800" : "bg-sky-500 hover:bg-sky-400"}`}>Go to My rides</Link>
      </div>
    );

  const map = picking && (
    <div ref={showMap} className="scroll-mb-24 space-y-1.5">
      <MapView
        testId="broadcast-map"
        className="h-72 ring-2 ring-amber-500"
        points={[...(pickup ? [{ point: pickup.point, color: "#0EA5E9", label: "From" }] : []), ...(destination ? [{ point: destination.point, color: "#10B981", label: "To" }] : [])]}
        lines={route.data ? [{ coords: route.data.geometry, color: "#0EA5E9", dashed: route.data.source === "estimate" }] : []}
        onMapClick={(p) => mapPick.mutate(p)}
      />
      <div className="flex items-center justify-between gap-2 text-xs text-amber-300">
        <span>{mapPick.isPending ? "Identifying the spot…" : `Tap the map to set ${picking === "pickup" ? "From" : "To"}`}</span>
        <button type="button" data-testid="broadcast-map-close" onClick={() => setPicking(null)} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:text-white">Close map</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5" data-testid="broadcast-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">Publish a ride</h1>

      <Part label="How are you going?">
        <Segments id="broadcast-way" label="How are you going?" options={WAYS} value={way} onChange={setWay} />
        {way === "own_car" && <Segments id="broadcast-vehicle" label="Car or bike" options={[["car", "Car"], ["bike", "Bike"]] as const} value={vehicle} onChange={setVehicle} />}
        {way === "booked" && <Segments id="broadcast-provider" label="Which cab" options={CAB_PROVIDERS.map((m) => [m, m === "other" ? "Other" : MODE_LABELS[m]] as const)} value={cab} onChange={setCab} />}
        {way === "will_book" && <p data-testid="broadcast-planned-note" className="text-sm text-slate-400">Find people first, then book the cab together.</p>}
      </Part>

      <PlacePicker id="pickup" title="From" accent="#0EA5E9" value={pickup} onChange={setPickup} pickingOnMap={picking === "pickup"} onPickOnMap={() => setPicking(picking === "pickup" ? null : "pickup")} near={destination?.point} />
      {picking === "pickup" && map}
      <PlacePicker id="destination" title="To" accent="#10B981" value={destination} onChange={setDestination} pickingOnMap={picking === "destination"} onPickOnMap={() => setPicking(picking === "destination" ? null : "destination")} near={pickup?.point} />
      {picking === "destination" && map}
      {route.data && (
        <p data-testid="broadcast-route-summary" className="text-sm text-slate-400">
          {formatKm(route.data.distance_km)}, about {howLong(driveMinutes(route.data.distance_km, leaving ?? new Date(), route.data.duration_min) * 60_000)} with traffic
        </p>
      )}

      <Part label="When do you leave?">
        {arriving ? (
          <p data-testid="broadcast-after-landing" className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">
            {exit} minutes after your {kind} arrives{leaving ? `: ${formatDeparture(leaving.toISOString())}` : ""}
          </p>
        ) : (
          <>
            <Segments id="broadcast-day" label="When do you leave?" options={DAYS} value={day} onChange={setDay} />
            <div className="flex gap-3">
              {day === "other" && <Input aria-label="Day" data-testid="broadcast-date-input" type="date" min={toLocalInputValue(new Date()).slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} className={cn(box, "min-w-0 flex-1 appearance-none [color-scheme:var(--scheme)]")} />}
              <Input aria-label="Time" data-testid="broadcast-time-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(box, "min-w-0 flex-1 appearance-none [color-scheme:var(--scheme)]")} />
            </div>
          </>
        )}
      </Part>

      <div className="grid grid-cols-2 items-start gap-3">
        <Part label="Seats free">
          <div className="flex h-12 items-center justify-between rounded-xl border border-slate-700 bg-slate-900 px-1">
            <button type="button" data-testid="broadcast-seats-decrement" aria-label="Fewer seats" disabled={seats <= 1} onClick={() => setSeats(seats - 1)} className="size-10 rounded-lg text-xl text-white hover:bg-slate-800 disabled:opacity-30">−</button>
            <b data-testid="broadcast-seats-value" className="text-lg text-white">{seats}</b>
            <button type="button" data-testid="broadcast-seats-increment" aria-label="More seats" disabled={seats >= maxSeats} onClick={() => setSeats(seats + 1)} className="size-10 rounded-lg text-xl text-white hover:bg-slate-800 disabled:opacity-30">+</button>
          </div>
        </Part>
        <Part label="Price per seat" htmlFor="seat-price">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base text-slate-300">₹</span>
            <Input id="seat-price" data-testid="broadcast-seat-price-input" inputMode="numeric" maxLength={6} value={price} onChange={(e) => setTypedPrice(e.target.value.replace(/\D/g, ""))} className={cn(box, "pl-9 font-semibold")} />
          </div>
        </Part>
        {suggested && cabFare ? (
          <p data-testid="broadcast-suggested" className="col-span-2 text-sm text-slate-400">A cab here is about {formatMoney(cabFare)}. Shared by {seats + 1} people it is {formatMoney(suggested)} each. You can change it.</p>
        ) : null}
      </div>

      <div className="space-y-5">
        <button type="button" data-testid="broadcast-more" aria-expanded={more} onClick={() => setMore(!more)} className="flex min-h-13 w-full items-center gap-2 rounded-xl border border-slate-700 px-4 text-left">
          <span className="flex-1 font-semibold text-white">More options</span>
          <span className="text-sm text-slate-400">{more ? "Hide" : "Note, women only"}</span>
          <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", more && "rotate-180")} />
        </button>
        {more && (
          <div className="space-y-5" data-testid="broadcast-more-options">
            {way === "own_car" && (
              <Part label="Vehicle number" htmlFor="vehicle-number">
                <Input id="vehicle-number" data-testid="broadcast-vehicle-number-input" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())} maxLength={15} placeholder="MH 12 AB 1234" className={box} />
                <p className="text-sm text-slate-400">Only a confirmed rider sees it.</p>
              </Part>
            )}
            <Part label="Note for riders" htmlFor="vehicle-note">
              <Input id="vehicle-note" data-testid="broadcast-vehicle-note-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="White Swift, meet at Gate 4" className={box} />
            </Part>
            <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-panel">
              {isWoman ? (
                <Switch id="women-only-toggle" title="Women-only ride" text="Only women can see it" on={womenOnly} onChange={setWomenOnly} />
              ) : (
                <div className="px-4 py-3">
                  <p className="font-semibold text-white">Women-only ride</p>
                  <p className="text-sm text-slate-400">For women. Choose "Woman" in <Link to="/profile" data-testid="women-only-profile-link" className="text-sky-300 underline">My profile</Link> to use it.</p>
                </div>
              )}
              <div>
                <Switch id="arrival-mode-toggle" title="I arrive by flight or train" text="Add the number and time" on={arriving} onChange={setArriving} />
                {arriving && (
                  <div className="space-y-4 px-4 pt-1 pb-4">
                    <Segments id="arrival-kind" label="Flight or train" options={[["flight", "Flight"], ["train", "Train"]] as const} value={kind} onChange={(k) => { setKind(k); setLive(null); }} />
                    <Part label={kind === "flight" ? "Flight number" : "Train number"} htmlFor="arrival-number">
                      <Input id="arrival-number" data-testid="arrival-number-input" value={number} onChange={(e) => { setNumber(e.target.value.toUpperCase()); setLive(null); }} placeholder={kind === "flight" ? "6E 2134" : "12628"} maxLength={12} className={box} />
                    </Part>
                    <Part label="Arrives at" htmlFor="arrival-at">
                      <Input id="arrival-at" data-testid="arrival-time-input" type="datetime-local" value={arrivalAt} onChange={(e) => { setArrivalAt(e.target.value); setLive(null); }} className={cn(box, "min-w-0 appearance-none [color-scheme:var(--scheme)]")} />
                    </Part>
                    {kind === "flight" && (
                      <Button type="button" variant="outline" data-testid="arrival-live-lookup-button" disabled={flight.isPending || number.trim().length < 2} onClick={() => flight.mutate()} className="h-12 w-full rounded-xl border-slate-600">
                        {flight.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plane className="size-4" />} Find the landing time
                      </Button>
                    )}
                    {live && <p data-testid="arrival-live-badge" className="text-sm text-emerald-300">Flight status: {live}</p>}
                    <Part label="Minutes to come out">
                      <Segments id="arrival-exit" label="Minutes to come out" options={EXIT_MINUTES.map((m) => [m, m] as const)} value={exit} onChange={setExit} />
                    </Part>
                    <p className="text-sm text-slate-400">People see your ride after you arrive.</p>
                  </div>
                )}
              </div>
            </div>
            <Part label="Show me people starting">
              <Segments id="broadcast-near" label="Show me people starting" options={HOW_NEAR} value={near} onChange={setNear} />
            </Part>
          </div>
        )}
      </div>

      <Button data-testid="broadcast-submit-button" onClick={publish} disabled={create.isPending} className="h-14 w-full rounded-xl bg-emerald-600 text-base font-semibold text-white hover:bg-emerald-500">
        {create.isPending && <Loader2 className="size-5 animate-spin" />} Publish ride
      </Button>
    </div>
  );
}
