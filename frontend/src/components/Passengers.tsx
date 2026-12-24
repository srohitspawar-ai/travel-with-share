import { Star } from "lucide-react";
import type { RidePassenger } from "@/lib/types";

/** Someone in the vehicle: the driver, a passenger, or the viewer still waiting for a reply. */
export type RidePerson = RidePassenger & { tag?: string };

/** Who is on the ride. First names and areas only, never an address or number. */
export default function Passengers({ people, title = "Passengers", testId }: { people: RidePerson[]; title?: string; testId: string }) {
  return (
    <section data-testid={testId} className="space-y-3">
      <h3 className="font-heading text-base font-bold text-white">{title}</h3>
      {!people.length && <p className="text-sm text-slate-400">No passengers yet. You can be the first.</p>}
      {people.map((p, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-full font-heading text-lg font-bold text-white ${p.is_me ? "bg-sky-600" : "bg-slate-800"}`}>{p.name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 font-semibold text-white">
              <span>{p.is_me ? "You" : p.name}{p.seats > 1 && <span className="font-normal text-slate-400"> + {p.seats - 1} more</span>}</span>
              {p.rating != null && <span className="flex items-center gap-0.5 text-xs font-normal text-amber-300"><Star className="size-3 fill-amber-300" /> {p.rating.toFixed(1)}</span>}
            </p>
            {p.from_place && p.to_place && <p className="truncate text-sm text-slate-400">{p.from_place === p.to_place ? `In ${p.from_place}` : `${p.from_place} → ${p.to_place}`}</p>}
          </div>
          {p.tag && <span className="shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-xs text-slate-300">{p.tag}</span>}
        </div>
      ))}
    </section>
  );
}
