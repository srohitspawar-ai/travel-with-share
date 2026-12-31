import { Navigation, Phone } from "lucide-react";
import { formatKm } from "@/lib/format";
import { phoneText } from "@/lib/roadHelp";
import type { HelpPlace } from "@/lib/roadHelp";
import { cn } from "@/lib/utils";

export const ACTION = "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl font-semibold text-white";

/** One place in Help on the road: how far, call, show the way. */
export default function PlaceCard({ place: p, from, index: i, icon, color, badge, line, number, children }: { place: HelpPlace; from?: string; index: number; icon: React.ReactNode; color: string; badge?: React.ReactNode; line?: React.ReactNode; /** Write the phone number on the card. */ number?: boolean; children?: React.ReactNode }) {
  return (
    <section data-testid={`help-place-${i}`} className="space-y-3 rounded-2xl border border-slate-800 bg-panel p-4">
      <div className="flex items-center gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", color)}>{icon}</span>
        <span className="min-w-0"><b className="block text-base break-words text-white">{p.name}</b><span className="text-sm text-slate-300">{formatKm(p.distance_km)} {from ? `from ${from}` : "away"}</span>{p.plugs && <span data-testid={`help-plugs-${i}`} className="block text-sm text-emerald-300">{p.plugs.startsWith("For") ? "" : "Plugs: "}{p.plugs}</span>}</span>
      </div>
      {(badge || line) && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{badge}{line}</div>}
      {number && (p.phone
        ? <p data-testid={`help-number-${i}`} className="flex items-center gap-2 text-xl font-bold text-white"><Phone aria-hidden className="size-5 shrink-0 text-emerald-400" />{phoneText(p.phone)}</p>
        : <p data-testid={`help-no-number-${i}`} className="text-sm text-slate-300">No phone number found</p>)}
      <div className="flex gap-2">
        {p.phone && <a href={`tel:${p.phone}`} data-testid={`help-phone-${i}`} className={cn(ACTION, "bg-emerald-600 hover:bg-emerald-500")}><Phone className="size-5" /> Call</a>}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" data-testid={`help-way-${i}`} className={cn(ACTION, "bg-sky-600 hover:bg-sky-500")}><Navigation className="size-5" /> Show the way</a>
      </div>
      {children}
    </section>
  );
}
