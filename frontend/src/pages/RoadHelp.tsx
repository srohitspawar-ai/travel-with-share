import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BedDouble, ExternalLink, Fuel, Hospital, Images, Loader2, Phone, Shield, Utensils, Wrench, Zap, type LucideIcon } from "lucide-react";
import FoodNear from "@/components/FoodNear";
import NearPlace, { type Near } from "@/components/NearPlace";
import PlaceCard, { ACTION } from "@/components/PlaceCard";
import Segments from "@/components/Segments";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { isRough, roughText } from "@/lib/fix";
import { countText, findHelp, photosUrl, USUAL_KM, widerThan, type HelpKind } from "@/lib/roadHelp";
import { useDebounced } from "@/lib/useDebounced";
import { rememberSpot } from "@/lib/whereAmI";
import { cn } from "@/lib/utils";
import type { PlaceResult } from "@/lib/types";

/** `tab`: petrol, CNG and electric share one box on the page before, and are three buttons on the list. */
const KINDS: { kind: HelpKind; title: string; text: string; list: string; icon: LucideIcon; color: string; tab?: string; google?: string }[] = [
  { kind: "mechanic", title: "Mechanic", text: "Car, bike, tyre", list: "Mechanics near you", icon: Wrench, color: "bg-sky-500 text-white" },
  { kind: "petrol", title: "Petrol, CNG, charger", text: "Fill or charge your vehicle", list: "Petrol pumps near you", icon: Fuel, color: "bg-emerald-500 text-white", tab: "Petrol, diesel", google: "Petrol pump" },
  { kind: "cng", title: "CNG pump", text: "", list: "CNG pumps near you", icon: Fuel, color: "bg-emerald-500 text-white", tab: "CNG" },
  { kind: "electric", title: "EV charging station", text: "", list: "Electric chargers near you", icon: Zap, color: "bg-emerald-500 text-white", tab: "Electric" },
  { kind: "hospital", title: "Hospital", text: "Doctor, first aid", list: "Hospitals near you", icon: Hospital, color: "bg-rose-600 text-white" },
  { kind: "hotel", title: "Hotel to stay", text: "Hotel, lodge", list: "Hotels near you", icon: BedDouble, color: "bg-amber-500 text-slate-950" },
  { kind: "food", title: "Food, dhaba", text: "Eat and rest", list: "Food near you", icon: Utensils, color: "bg-amber-500 text-slate-950" },
  { kind: "police", title: "Police station", text: "Nearest police", list: "Police near you", icon: Shield, color: "bg-sky-500 text-white" },
];

function Emergency() {
  return (
    <section data-testid="help-emergency" className="space-y-3 rounded-2xl border-2 border-rose-500 bg-rose-500/10 p-4">
      <h2 className="font-heading text-lg font-bold text-white">Accident or someone hurt?</h2>
      <a href="tel:112" data-testid="help-call-112" className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-rose-600 font-heading text-2xl font-extrabold text-white hover:bg-rose-500"><Phone className="size-7" /> Call 112</a>
      <p className="text-sm text-slate-200">Police, ambulance and fire. Free, all India.</p>
      <a href="tel:1033" data-testid="help-call-1033" className="flex min-h-14 items-center gap-3 rounded-xl border border-rose-400/60 px-4 py-3 text-white hover:border-rose-300">
        <Phone className="size-5 shrink-0" />
        <span><b className="block">Call 1033</b><span className="block text-sm text-slate-200">On a national highway: crane, ambulance</span></span>
      </a>
    </section>
  );
}

const FUEL = KINDS.filter((k) => k.tab);

const BACK = "inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white";

/** First what saves a life, then what is near. Works signed out, and the two calls work without internet. */
export function RoadHelp() {
  return (
    <div className="space-y-4" data-testid="help-page">
      <Link to="/" className={BACK}><ArrowLeft className="size-4" /> Home</Link>
      <h1 className="font-heading text-2xl font-extrabold text-white">Help on the road</h1>
      <Emergency />
      <h2 className="font-heading text-lg font-bold text-white">What do you need near you?</h2>
      <div className="grid grid-cols-2 gap-3">
        {KINDS.filter((k) => k.text).map(({ kind, title, text, icon: Icon, color }) => (
          <Link key={kind} to={`/help/${kind}`} data-testid={`help-${kind}`} className="flex min-h-32 flex-col justify-between gap-2 rounded-2xl border border-slate-700 bg-panel p-4 transition-colors hover:border-slate-500">
            <span className={cn("flex size-12 items-center justify-center rounded-xl", color)}><Icon className="size-7" /></span>
            <span><span className="block font-heading text-base leading-tight font-bold text-white">{title}</span><span className="block text-sm text-slate-300">{text}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function whereNow(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), reject, { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 });
  });
}

const PAGE = 20;

export function RoadHelpList() {
  const { kind } = useParams();
  const navigate = useNavigate();
  const k = KINDS.find((x) => x.kind === kind);
  const [near, setNear] = useState<Near | null>(null);
  const [km, setKm] = useState<number | null>(null); // null: nobody changed it
  const [show, setShow] = useState(PAGE);
  const asked = useDebounced(km, 700);
  const here = useQuery({ queryKey: ["help-here"], queryFn: whereNow, retry: false, staleTime: 60_000, gcTime: 60_000, refetchOnWindowFocus: false, enabled: !near });
  const mine = near ? undefined : here.data;
  useEffect(() => {
    if (mine) rememberSpot(mine);
  }, [mine]);
  const at = near ?? mine;
  const spot = at && `${at.lat.toFixed(4)},${at.lng.toFixed(4)}`;
  const search = useQuery({ queryKey: ["help", kind, spot, asked], queryFn: () => findHelp(k!.kind, at!.lat, at!.lng, asked), enabled: !!k && !!at, retry: false, staleTime: 300_000 });
  const area = useQuery({ queryKey: ["help-area", spot], queryFn: () => apiGet<PlaceResult>(`/geo/reverse?lat=${at!.lat}&lng=${at!.lng}`), enabled: !!mine, retry: false, staleTime: 300_000 });
  if (!k) return <Navigate to="/help" replace />;
  const Icon = k.icon;
  const noPlace = !near && here.isError && !here.isFetching;
  const locating = !near && here.isFetching;
  const looking = locating || search.isFetching || km !== asked;
  const places = looking || noPlace ? undefined : search.data?.places;
  const shownKm = km ?? search.data?.km ?? USUAL_KM;
  const wider = widerThan(shownKm);
  const full = near ? near.label.split(", ").slice(0, 3).join(", ") : undefined;
  const google = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${k.google ?? k.title} near ${full ?? "me"}`)}`;
  const me = mine && area.data && area.data.name !== "Pinned location" ? area.data.name : null;
  const again = () => (noPlace ? here.refetch() : search.refetch());
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShow(PAGE); };
  // "Use my location" after it failed is a new try.
  const chooseNear = change((n: Near | null) => { setNear(n); if (!n && here.isError) void here.refetch(); });
  const chooseKm = change(setKm);

  return (
    <div className="space-y-4" data-testid="help-list-page">
      <Link to="/help" className={BACK}><ArrowLeft className="size-4" /> Help on the road</Link>
      <h1 data-testid="help-title" className="font-heading text-2xl font-extrabold break-words text-white">{near ? k.list.replace("near you", `near ${near.name}`) : k.list}</h1>
      {k.tab && <Segments id="fuel" label="What do you need?" options={FUEL.map((f) => [f.kind, f.tab!] as const)} value={k.kind} onChange={(f) => { setShow(PAGE); navigate(`/help/${f}`, { replace: true }); }} />}
      {kind === "hospital" && <a href="tel:112" data-testid="help-list-112" className={cn(ACTION, "bg-rose-600 hover:bg-rose-500")}><Phone className="size-5" /> Someone hurt? Call 112</a>}
      <NearPlace near={near} me={me} km={shownKm} onNear={chooseNear} onKm={chooseKm} />
      {mine && isRough(mine.accuracy) && <p data-testid="help-rough" className="text-sm text-amber-200">Your location is {roughText(mine.accuracy)}.</p>}

      {looking && <p data-testid="help-looking" className="flex items-center gap-2 text-base text-white"><Loader2 className="size-5 animate-spin text-sky-400" /> {locating ? "Finding where you are…" : near ? `Searching near ${near.name}…` : "Searching near you…"}</p>}
      {!looking && (noPlace || search.isError) && (
        <div data-testid="help-error" className="space-y-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4">
          <p className="text-sm text-amber-100">{noPlace ? "We cannot see where you are. Turn on location and allow it for this website, or tap Change and type a place." : "The search did not work. Check your internet and try again."}</p>
          <Button data-testid="help-again" onClick={() => void again()} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Try again</Button>
        </div>
      )}
      {places?.length === 0 && (
        <div data-testid="help-none" className="space-y-3 rounded-2xl border border-slate-800 bg-panel p-4">
          <p className="text-sm text-slate-200">Our map has none within {shownKm} km. Google Maps may know more.</p>
          {wider && <Button data-testid="help-wider" onClick={() => chooseKm(wider)} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Look within {wider} km</Button>}
        </div>
      )}
      {!!places?.length && km === null && shownKm > USUAL_KM && <p data-testid="help-widened" className="text-sm text-amber-200">None within {USUAL_KM} km, so we looked further.</p>}

      {kind === "food" ? !noPlace && <FoodNear places={places} km={shownKm} near={near?.name} full={full} icon={<Icon className="size-6" />} color={k.color} /> : (
        <>
          {!!places?.length && <p data-testid="help-count" className="text-sm text-slate-300">{countText(places.length, shownKm, near?.name)}</p>}
          {places?.slice(0, show).map((p, i) => <PlaceCard key={`${p.lat},${p.lng}`} place={p} from={near?.name} index={i} icon={<Icon className="size-6" />} color={k.color} number={kind === "hotel"}>
            {kind === "hotel" && <a href={photosUrl(p)} target="_blank" rel="noreferrer" data-testid={`help-photos-${i}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-600 font-semibold text-white hover:bg-slate-800"><Images aria-hidden className="size-5" /> See photos on Google</a>}
          </PlaceCard>)}
          {!!places && places.length > show && <button type="button" data-testid="help-more" onClick={() => setShow(show + PAGE)} className="min-h-12 w-full rounded-xl border border-slate-600 font-semibold text-white hover:border-slate-400">Show more</button>}
        </>
      )}
      {(kind !== "food" || noPlace) && <a href={google} target="_blank" rel="noreferrer" data-testid="help-google" className={cn(ACTION, "border border-slate-600 bg-slate-800 hover:border-slate-400")}><ExternalLink className="size-5" /> Search in Google Maps</a>}
      {!!places?.length && <p className="text-sm text-slate-400">A place may be closed or may have moved. Call first when there is a number. Places from OpenStreetMap.</p>}
    </div>
  );
}
