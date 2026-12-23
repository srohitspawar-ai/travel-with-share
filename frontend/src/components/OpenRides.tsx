import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import InterestButton from "@/components/InterestButton";
import RideCard, { EmptyState } from "@/components/RideCard";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Ride } from "@/lib/types";

const KINDS = [["all", "Everyone"], ["organisers", "Booking / booked / driving"], ["joiners", "Looking to join"]] as const;

/** All open rides, browsable without searching. */
export default function OpenRides() {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  const open = useQuery({ queryKey: ["rides", "open", kind], queryFn: () => apiGet<Ride[]>(`/rides/open${kind === "all" ? "" : `?kind=${kind}`}`), refetchInterval: 30_000 });

  return (
    <section className="space-y-2" data-testid="open-rides">
      <h2 className="font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase">Who's going your way?</h2>
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" data-testid={`open-rides-filter-${k}`} onClick={() => setKind(k)} className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", kind === k ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400")}>
            {label}
          </button>
        ))}
      </div>
      {open.isError && <p className="text-sm text-slate-400">Could not load broadcasts right now.</p>}
      {open.data && open.data.length === 0 && (
        <EmptyState testId="open-rides-empty" title="No broadcasts yet" body="Be the first — broadcast your ride and anyone heading the same way can find you." cta={{ to: "/broadcast", label: "Broadcast now" }} />
      )}
      <div className="space-y-3">
        {open.data?.map((r) => (
          <RideCard key={r.id} ride={r} invite testId={`open-ride-${r.id}`} action={<InterestButton ride={r} testId={`open-ride-interest-${r.id}`} />} />
        ))}
      </div>
    </section>
  );
}
