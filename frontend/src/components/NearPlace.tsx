import { useState } from "react";
import { SignInButton, useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { Crosshair, Loader2, MapPin, Minus, Plus, Search, X } from "lucide-react";
import { apiGet } from "@/lib/api";
import { MAX_KM, toKm } from "@/lib/roadHelp";
import type { PlaceResult } from "@/lib/types";
import { useDebounced } from "@/lib/useDebounced";
import { lastSpot } from "@/lib/whereAmI";
import { cn } from "@/lib/utils";

export interface Near { name: string; label: string; lat: number; lng: number }

const LABEL = "text-sm text-slate-300";
const BOX = "flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-3 text-left";

function Chooser({ onPick, onClose }: { onPick: (n: Near | null) => void; onClose: () => void }) {
  const { isSignedIn } = useUser();
  const [q, setQ] = useState("");
  const typed = useDebounced(q.trim(), 350);
  const spot = lastSpot();
  const bias = spot ? `&lat=${spot.lat}&lng=${spot.lng}` : "";
  // Suggestions are quick but know fewer names, so the full search is asked when they have none.
  const found = useQuery({
    queryKey: ["help-place", typed.toLowerCase(), bias],
    queryFn: async () => {
      const ask = (way: string) => apiGet<PlaceResult[]>(`/geo/${way}?q=${encodeURIComponent(typed)}${bias}`);
      const quick = await ask("suggest").catch(() => []);
      return quick.length ? quick : ask("search");
    },
    enabled: !!isSignedIn && typed.length >= 3,
    staleTime: 300_000,
    retry: false,
  });
  const waiting = q.trim().length >= 3 && (typed !== q.trim() || found.isFetching);
  const row = "block min-h-12 w-full px-4 py-2.5 text-left hover:bg-slate-800";
  return (
    <div data-testid="near-chooser" className="overflow-hidden rounded-xl border-2 border-sky-400 bg-slate-900">
      {isSignedIn && <div className="relative border-b border-slate-700">
        <Search aria-hidden className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
        <input autoFocus data-testid="near-input" type="text" autoComplete="off" enterKeyHint="search" aria-label="Type a place" placeholder="Type a place, like Kharadi Pune" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} className="h-12 w-full bg-transparent pr-12 pl-11 text-base text-white placeholder:text-slate-400 focus:outline-none" />
        <span className="absolute top-0.5 right-0.5 flex size-11 items-center justify-center text-slate-300">{waiting ? <Loader2 className="size-5 animate-spin" /> : <button type="button" aria-label="Close" data-testid="near-close" onClick={onClose} className="flex size-11 items-center justify-center"><X className="size-5" /></button>}</span>
      </div>}
      <button type="button" data-testid="near-me" onClick={() => onPick(null)} className={cn(row, "flex items-center gap-2 font-semibold text-sky-300")}><Crosshair className="size-5" /> Use my location</button>
      {!isSignedIn && <SignInButton mode="modal"><button type="button" data-testid="near-sign-in" className={cn(row, "border-t border-slate-800 font-semibold text-white")}>Sign in to type a place</button></SignInButton>}
      {!waiting && typed.length >= 3 && (
        <ul className="divide-y divide-slate-800 border-t border-slate-800">
          {found.data?.map((r, i) => <li key={`${r.lat},${r.lng},${i}`}><button type="button" data-testid={`near-result-${i}`} onClick={() => onPick({ name: r.name, label: r.label, lat: r.lat, lng: r.lng })} className={row}><b className="block break-words text-white">{r.name}</b><span className="line-clamp-2 text-sm text-slate-300">{r.label}</span></button></li>)}
          {found.data?.length === 0 && <li data-testid="near-none" className="px-4 py-3 text-sm text-slate-200">No place with this name. Check the spelling, or add the city.</li>}
          {found.isError && <li role="alert" className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-amber-100">Place search did not work.<button type="button" onClick={() => void found.refetch()} className="min-h-11 font-semibold text-sky-300">Try again</button></li>}
        </ul>
      )}
    </div>
  );
}

/** Around which place, and how far. The page keeps the answers; `me` is the name of the area the phone is in. */
export default function NearPlace({ near, me, km, onNear, onKm }: { near: Near | null; me?: string | null; km: number; onNear: (n: Near | null) => void; onKm: (km: number) => void }) {
  const [open, setOpen] = useState(false);
  // Only while the box is being typed in, so it can be empty for a moment.
  const [typed, setTyped] = useState<string | null>(null);
  const step = (by: number) => { setTyped(null); onKm(Math.min(MAX_KM, Math.max(1, km + by))); };
  const button = "flex h-12 items-center justify-center rounded-xl border border-slate-700 bg-[#111827] text-sky-300 hover:border-slate-500 disabled:opacity-40";
  return (
    <div data-testid="near-place" className="space-y-3">
      <div className="space-y-1.5">
        <p className={LABEL}>Search near</p>
        {open ? <Chooser onPick={(n) => { onNear(n); setOpen(false); }} onClose={() => setOpen(false)} /> : (
          <button type="button" data-testid="near-open" onClick={() => setOpen(true)} className={cn(BOX, "py-2 hover:border-slate-500")}>
            <MapPin className="size-5 shrink-0 text-sky-400" />
            <span className="min-w-0 flex-1"><b className="block break-words text-white">{near ? near.name : "My location"}</b>{(near ? near.label !== near.name : me) && <span className="line-clamp-1 text-sm text-slate-300">{near ? near.label : `Near ${me}`}</span>}</span>
            <span className="shrink-0 text-sm font-semibold text-sky-300">Change</span>
          </button>
        )}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="help-km" className={LABEL}>How far, in km</label>
        <div className="grid grid-cols-[3.25rem_1fr_3.25rem] gap-2">
          <button type="button" aria-label="1 km less" data-testid="km-less" disabled={km <= 1} onClick={() => step(-1)} className={button}><Minus className="size-5" /></button>
          <div className="relative">
            <input id="help-km" data-testid="km" type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" autoComplete="off" value={typed ?? String(km)} onFocus={(e) => e.target.select()}
              onChange={(e) => { const t = e.target.value.replace(/\D/g, "").slice(0, 3); setTyped(t); const n = toKm(t); if (n) onKm(n); }}
              onBlur={() => setTyped(null)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="h-12 w-full rounded-xl border border-slate-600 bg-slate-900 px-10 text-center text-lg font-bold text-white focus:border-sky-400 focus:outline-none" />
            <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm text-slate-300">km</span>
          </div>
          <button type="button" aria-label="1 km more" data-testid="km-more" disabled={km >= MAX_KM} onClick={() => step(1)} className={button}><Plus className="size-5" /></button>
        </div>
        {typed !== null && Number(typed) > MAX_KM && <p data-testid="km-most" className="text-sm text-amber-200">The most is {MAX_KM} km.</p>}
      </div>
    </div>
  );
}
