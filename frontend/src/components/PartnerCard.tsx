import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { Partner } from "@/lib/types";

/** Who to look for at the pickup: photo, name and vehicle number. None of this is ID-checked. */
export default function PartnerCard({ connectionId }: { connectionId: string }) {
  const q = useQuery({ queryKey: ["partner", connectionId], queryFn: () => apiGet<Partner>(`/connections/${connectionId}/partner`) });
  const p = q.data;
  if (!p) return null;
  return (
    <section data-testid="partner-card" className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      {p.photo_url ? (
        <img src={p.photo_url} alt={p.name} className="size-14 rounded-full object-cover" />
      ) : (
        <span className="flex size-14 items-center justify-center rounded-full bg-slate-800 font-heading text-xl font-bold text-white">{p.name.charAt(0)}</span>
      )}
      <div className="min-w-0">
        <p className="font-heading font-bold text-white">{p.name}</p>
        {p.rating != null && (
          <p className="flex items-center gap-1 text-xs text-amber-300"><Star className="size-3 fill-current" /> {p.rating.toFixed(1)} ({p.rating_count})</p>
        )}
        {p.vehicle_number && <p data-testid="partner-vehicle-number" className="mt-1 inline-block rounded border border-slate-600 px-2 font-mono text-sm text-white">{p.vehicle_number}</p>}
      </div>
    </section>
  );
}
