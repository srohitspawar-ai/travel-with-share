import { useState } from "react";
import { SignInButton, useUser } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Search, Star, X } from "lucide-react";
import { toast } from "sonner";
import PlaceCard from "@/components/PlaceCard";
import { apiPost, apiPut } from "@/lib/api";
import { FOODS, fits, googleFood, matchesFood, VEG_TEXT, type Veg, type VegChoice } from "@/lib/food";
import { errorMessage } from "@/lib/format";
import type { HelpPlace } from "@/lib/roadHelp";
import { cn } from "@/lib/utils";

interface Stars { average: number; people: number; mine: number | null }
type StarMap = Record<string, Stars>;

/** With fewer places than this, choosing "4 stars" would only show an empty list. */
const ENOUGH_STARS = 5;
const PAGE = 20;
const FIVE = [1, 2, 3, 4, 5];
const TONE: Record<Veg | "unknown", string> = {
  pure: "bg-emerald-500/15 text-emerald-200",
  both: "bg-amber-500/15 text-amber-200",
  some: "bg-emerald-500/15 text-emerald-200",
  non: "bg-rose-500/15 text-rose-200",
  unknown: "bg-slate-800 text-slate-300",
};

function VegBadge({ veg }: { veg: Veg | null | undefined }) {
  return <span data-testid="veg-label" className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold", TONE[veg ?? "unknown"])}><span aria-hidden className="size-2 rounded-full bg-current" />{veg ? VEG_TEXT[veg] : "Not known"}</span>;
}

function StarRow({ value, onPick, label }: { value: number; onPick: (n: number) => void; label: (n: number) => string }) {
  return <span className="flex">{FIVE.map((n) => <button key={n} type="button" aria-label={label(n)} aria-pressed={n === value} data-testid={`star-${n}`} onClick={() => onPick(n)} className="flex size-11 items-center justify-center"><Star className={cn("size-7", n <= value ? "fill-amber-400 text-amber-400" : "text-slate-500")} /></button>)}</span>;
}

function GiveStars({ place, stars }: { place: HelpPlace; stars?: Stars }) {
  const [open, setOpen] = useState(false);
  const { isSignedIn } = useUser();
  const qc = useQueryClient();
  const give = useMutation({
    mutationFn: (n: number) => apiPut<Stars>("/food/stars", { place_id: place.id, name: place.name.slice(0, 120), stars: n }),
    onSuccess: () => { toast.success("Thank you. Your stars are saved."); setOpen(false); },
    onError: (e) => toast.error(errorMessage(e, "Could not save your stars. Try again.")),
    onSettled: () => qc.invalidateQueries({ queryKey: ["food-stars"] }),
  });
  const button = "min-h-11 text-sm font-semibold text-sky-300 hover:text-sky-200";
  if (!isSignedIn) return <SignInButton mode="modal"><button type="button" data-testid="stars-sign-in" className={button}>Sign in to give stars</button></SignInButton>;
  if (!open) return <button type="button" data-testid="give-stars" onClick={() => setOpen(true)} className={button}>{stars?.mine ? `You gave ${stars.mine} ${stars.mine === 1 ? "star" : "stars"}. Change` : "Ate here? Give stars"}</button>;
  return <div data-testid="stars-form" className="flex flex-wrap items-center gap-x-3"><StarRow value={give.isPending ? give.variables : (stars?.mine ?? 0)} onPick={(n) => !give.isPending && give.mutate(n)} label={(n) => `Give ${n} ${n === 1 ? "star" : "stars"}`} /><button type="button" onClick={() => setOpen(false)} className={cn(button, "text-slate-300")}>Close</button></div>;
}

const OUT = "flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white hover:border-slate-400";

/** Food near the road: search, veg or non-veg, stars. `places` is missing while the search runs or after it failed. */
export default function FoodNear({ places, icon, color }: { places?: HelpPlace[]; icon: React.ReactNode; color: string }) {
  const [typed, setTyped] = useState("");
  const [veg, setVeg] = useState<VegChoice>("all");
  const [least, setLeast] = useState(0);
  const [show, setShow] = useState(PAGE);
  const { isSignedIn } = useUser();
  const ids = [...new Set((places ?? []).flatMap((p) => (p.id ? [p.id] : [])))];
  const q = useQuery({ queryKey: ["food-stars", ids], queryFn: () => apiPost<StarMap>("/food/stars/find", { ids }), enabled: !!isSignedIn && ids.length > 0, staleTime: 60_000, retry: 1 });
  const stars: StarMap = q.data ?? {};
  const canFilter = Object.keys(stars).length >= ENOUGH_STARS;
  const least_ = canFilter ? least : 0;
  const found = (places ?? []).filter((p) => matchesFood(p, typed) && fits(p.veg, veg) && (!least_ || (!!p.id && (stars[p.id]?.average ?? 0) >= least_)));
  const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShow(PAGE); };
  const search = pick(setTyped), chooseVeg = pick(setVeg), chooseStars = pick(setLeast);
  const google = googleFood(typed, veg);
  const chip = (on: boolean) => cn("min-h-11 rounded-xl border px-1 text-sm font-semibold", on ? "border-sky-400 bg-sky-500/15 text-white" : "border-slate-700 bg-[#111827] text-slate-200 hover:border-slate-500");
  return (
    <div className="space-y-3" data-testid="food-near">
      <div className="relative">
        <Search aria-hidden className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
        <input data-testid="food-search" type="text" enterKeyHint="search" aria-label="Search food or hotel name" placeholder="Search food or hotel name" maxLength={60} value={typed} onChange={(e) => search(e.target.value)} className="h-12 w-full rounded-xl border border-slate-700 bg-slate-900 pr-12 pl-11 text-base text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none" />
        {typed && <button type="button" aria-label="Clear search" data-testid="food-clear" onClick={() => search("")} className="absolute top-0.5 right-0.5 flex size-11 items-center justify-center text-slate-300"><X className="size-5" /></button>}
      </div>
      <div role="group" aria-label="Food" className="grid grid-cols-3 gap-2">{FOODS.map((f) => { const on = typed === f.name; return <button key={f.name} type="button" aria-pressed={on} data-testid="food-chip" onClick={() => search(on ? "" : f.name)} className={chip(on)}>{f.name}</button>; })}</div>
      <div role="group" aria-label="Veg or non-veg" className="grid grid-cols-3 gap-2">{([["all", "All"], ["veg", "Veg"], ["non", "Non-veg"]] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={veg === v} data-testid={`veg-${v}`} onClick={() => chooseVeg(v)} className={chip(veg === v)}>{t}</button>)}</div>
      {canFilter && <div data-testid="stars-filter" className="flex flex-wrap items-center justify-between rounded-xl border border-slate-700 bg-[#111827] px-1.5"><StarRow value={least} onPick={(n) => chooseStars(n === least ? 0 : n)} label={(n) => `${n} stars and more`} /><b className="px-2 py-2 text-sm text-white">{!least ? "Any stars" : least === 5 ? "Only 5" : `${least} or more`}</b></div>}
      {found.slice(0, show).map((p, i) => {
        const s = p.id ? stars[p.id] : undefined;
        return (
          <PlaceCard key={`${p.lat},${p.lng}`} place={p} index={i} icon={icon} color={color} badge={<VegBadge veg={p.veg} />}
            line={s && <span data-testid="stars" className="text-sm text-slate-300"><Star aria-hidden className="mr-1 inline size-4 fill-amber-400 align-[-3px] text-amber-400" /><b className="text-amber-300">{s.average.toFixed(1)}</b> from {s.people} {s.people === 1 ? "person" : "people"}</span>}>
            {p.id && <GiveStars place={p} stars={s} />}
          </PlaceCard>
        );
      })}
      {found.length > show && <button type="button" data-testid="food-more" onClick={() => setShow(show + PAGE)} className="min-h-12 w-full rounded-xl border border-slate-600 font-semibold text-white hover:border-slate-400">Show more</button>}
      {!!places?.length && !found.length && <p data-testid="food-none" className="rounded-2xl border border-slate-800 bg-[#111827] p-4 text-sm text-slate-200">Nothing like this on our map near you. Try the buttons below.</p>}
      <section className="space-y-2 pt-2">
        <h2 className="font-heading text-lg font-bold text-white">Find more</h2>
        <p className="text-sm text-slate-300">With photos and menu. Opens outside our app.</p>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(google)}`} target="_blank" rel="noreferrer" data-testid="food-google" className={OUT}><span className="shrink-0">Google Maps</span><span className="flex min-w-0 items-center gap-2 text-sm font-normal text-slate-300"><span className="truncate">{google}</span><ExternalLink className="size-4 shrink-0" /></span></a>
        {[["Zomato", "https://www.zomato.com/"], ["Swiggy", "https://www.swiggy.com/"]].map(([name, url]) => <a key={name} href={url} target="_blank" rel="noreferrer" data-testid={`food-${name.toLowerCase()}`} className={OUT}>{name}<ExternalLink className="size-4 shrink-0 text-slate-300" /></a>)}
      </section>
      <p className="text-sm text-slate-400">Veg and non-veg come from the map or the name of the place. If it matters to you, ask there before you eat.</p>
    </div>
  );
}
