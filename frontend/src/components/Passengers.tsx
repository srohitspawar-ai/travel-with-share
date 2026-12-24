import type { RidePassenger } from "@/lib/types";

/** Who else is on the ride. First names and areas only, never an address or number. */
export default function Passengers({ people, title = "Passengers", testId }: { people: RidePassenger[]; title?: string; testId: string }) {
  return (
    <section data-testid={testId} className="space-y-3">
      <h3 className="font-heading text-base font-bold text-white">{title}</h3>
      {!people.length && <p className="text-sm text-slate-400">No passengers yet. You can be the first.</p>}
      {people.map((p, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-800 font-heading text-lg font-bold text-white">{p.name.charAt(0).toUpperCase()}</span>
          <div className="min-w-0">
            <p className="font-semibold text-white">{p.is_me ? "You" : p.name}{p.seats > 1 && <span className="font-normal text-slate-400"> + {p.seats - 1} more</span>}</p>
            {p.from_place && p.to_place && <p className="truncate text-sm text-slate-400">{p.from_place === p.to_place ? `In ${p.from_place}` : `${p.from_place} → ${p.to_place}`}</p>}
          </div>
        </div>
      ))}
    </section>
  );
}
