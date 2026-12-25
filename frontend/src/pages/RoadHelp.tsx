import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BedDouble, ExternalLink, Fuel, Hospital, Loader2, MapPin, Navigation, Phone, Shield, Utensils, Wrench, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { isRough, roughText } from "@/lib/fix";
import { formatKm } from "@/lib/format";
import { findHelp, type HelpKind } from "@/lib/roadHelp";
import { rememberSpot } from "@/lib/whereAmI";
import { cn } from "@/lib/utils";
import type { PlaceResult } from "@/lib/types";

const KINDS: { kind: HelpKind; title: string; text: string; list: string; icon: LucideIcon; color: string }[] = [
  { kind: "mechanic", title: "Mechanic", text: "Car, bike, tyre", list: "Mechanics near you", icon: Wrench, color: "bg-sky-500 text-white" },
  { kind: "petrol", title: "Petrol pump", text: "Petrol, diesel, CNG", list: "Petrol pumps near you", icon: Fuel, color: "bg-emerald-500 text-white" },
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
        {KINDS.map(({ kind, title, text, icon: Icon, color }) => (
          <Link key={kind} to={`/help/${kind}`} data-testid={`help-${kind}`} className="flex min-h-32 flex-col justify-between gap-2 rounded-2xl border border-slate-700 bg-[#111827] p-4 transition-colors hover:border-slate-500">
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

const ACTION = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl font-semibold text-white";

export function RoadHelpList() {
  const { kind } = useParams();
  const k = KINDS.find((x) => x.kind === kind);
  const here = useQuery({ queryKey: ["help-here"], queryFn: whereNow, retry: false, staleTime: 60_000, gcTime: 60_000, refetchOnWindowFocus: false });
  const at = here.data;
  useEffect(() => {
    if (at) rememberSpot(at);
  }, [at]);
  const spot = at && `${at.lat.toFixed(4)},${at.lng.toFixed(4)}`;
  const places = useQuery({ queryKey: ["help", kind, spot], queryFn: () => findHelp(k!.kind, at!.lat, at!.lng), enabled: !!k && !!at, retry: false, staleTime: 300_000 });
  const area = useQuery({ queryKey: ["help-area", spot], queryFn: () => apiGet<PlaceResult>(`/geo/reverse?lat=${at!.lat}&lng=${at!.lng}`), enabled: !!at, retry: false, staleTime: 300_000 });
  if (!k) return <Navigate to="/help" replace />;
  const Icon = k.icon;
  const looking = here.isFetching || places.isFetching;
  const google = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${k.title} near me`)}`;
  const near = area.data && area.data.name !== "Pinned location" ? area.data.name : null;
  const again = () => (here.isError ? here.refetch() : places.refetch());

  return (
    <div className="space-y-4" data-testid="help-list-page">
      <Link to="/help" className={BACK}><ArrowLeft className="size-4" /> Help on the road</Link>
      <h1 className="font-heading text-2xl font-extrabold text-white">{k.list}</h1>
      {kind === "hospital" && <a href="tel:112" data-testid="help-list-112" className={cn(ACTION, "bg-rose-600 hover:bg-rose-500")}><Phone className="size-5" /> Someone hurt? Call 112</a>}
      {at && !here.isFetching && <p className="flex items-center gap-2 text-sm text-slate-300"><MapPin className="size-4 shrink-0 text-sky-400" /> {near ? `Near ${near}, nearest first` : "Nearest first"}</p>}
      {at && isRough(at.accuracy) && <p data-testid="help-rough" className="text-sm text-amber-200">Your location is {roughText(at.accuracy)}.</p>}

      {looking && !places.data && <p data-testid="help-looking" className="flex items-center gap-2 text-base text-white"><Loader2 className="size-5 animate-spin text-sky-400" /> {here.isFetching ? "Finding where you are…" : "Searching near you…"}</p>}
      {!looking && (here.isError || places.isError) && (
        <div data-testid="help-error" className="space-y-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4">
          <p className="text-sm text-amber-100">{here.isError ? "We cannot see where you are. Turn on location and allow it for this website, then try again." : "The search did not work. Check your internet and try again."}</p>
          <Button data-testid="help-again" onClick={() => void again()} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Try again</Button>
        </div>
      )}
      {places.data?.length === 0 && !looking && <p data-testid="help-none" className="rounded-2xl border border-slate-800 bg-[#111827] p-4 text-sm text-slate-200">Our map has none within 30 km. Google Maps may know more.</p>}

      {places.data?.map((p, i) => (
        <section key={`${p.lat},${p.lng}`} data-testid={`help-place-${i}`} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-center gap-3">
            <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", k.color)}><Icon className="size-6" /></span>
            <span className="min-w-0"><b className="block text-base break-words text-white">{p.name}</b><span className="text-sm text-slate-300">{formatKm(p.distance_km)} away</span></span>
          </div>
          <div className="flex gap-2">
            {p.phone && <a href={`tel:${p.phone}`} data-testid={`help-phone-${i}`} className={cn(ACTION, "bg-emerald-600 hover:bg-emerald-500")}><Phone className="size-5" /> Call</a>}
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" data-testid={`help-way-${i}`} className={cn(ACTION, "bg-sky-600 hover:bg-sky-500")}><Navigation className="size-5" /> Show the way</a>
          </div>
        </section>
      ))}
      <a href={google} target="_blank" rel="noreferrer" data-testid="help-google" className={cn(ACTION, "border border-slate-600 bg-slate-800 hover:border-slate-400")}><ExternalLink className="size-5" /> Search in Google Maps</a>
      {!!places.data?.length && <p className="text-sm text-slate-400">A place may be closed or may have moved. Call first when there is a number. Places from OpenStreetMap.</p>}
    </div>
  );
}
