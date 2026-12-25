import { Link, useParams } from "react-router-dom";
import { Show, SignInButton } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { Clock, ShieldCheck, Star, Users } from "lucide-react";
import { apiGet } from "@/lib/api";
import InterestButton from "@/components/InterestButton";
import { ParticipationBadge, RouteLines } from "@/components/RideCard";
import { formatDeparture, PARTICIPATION } from "@/lib/format";
import type { PublicRide, Ride } from "@/lib/types";

function SignedInInterest({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["ride", id], queryFn: () => apiGet<Ride>(`/rides/${id}`), retry: false });
  if (q.isError) return <p data-testid="shared-ride-unavailable" className="text-sm text-rose-300">This ride isn't available to you.</p>;
  if (!q.data) return null;
  return <InterestButton ride={q.data} testId="shared-ride-interest-button" />;
}

export default function SharedRide() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["public-ride", id], queryFn: () => apiGet<PublicRide>(`/rides/${id}/public`), retry: false });
  if (q.isError)
    return (
      <div data-testid="shared-ride-page" className="space-y-3 pt-6 text-center">
        <p className="font-heading text-xl font-bold text-white">This ride is no longer available</p>
        <Link to="/find" className="text-sm text-sky-400">Find other travellers →</Link>
      </div>
    );
  const r = q.data;
  if (!r) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900" />;
  const open = r.status === "active" && r.seats_available > 0;
  return (
    <div data-testid="shared-ride-page" className="space-y-4 pt-2">
      <p data-testid="shared-ride-invite" className="font-heading text-2xl leading-tight font-extrabold text-white">“{PARTICIPATION[r.participation].invite}”</p>
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-white">
            {r.owner_name}
            {r.owner_rating != null && (
              <span data-testid="shared-ride-rating" className="ml-2 inline-flex items-center gap-0.5 text-xs text-amber-300"><Star className="size-3 fill-amber-300" /> {r.owner_rating} ({r.owner_rating_count})</span>
            )}
          </p>
          <ParticipationBadge participation={r.participation} vehicle={r.vehicle_type} testId="shared-ride-participation" />
        </div>
        {r.women_only && <p className="flex items-center gap-1.5 text-xs text-fuchsia-300"><ShieldCheck className="size-3.5" /> Women-only ride</p>}
        <RouteLines pickup={r.pickup_label} destination={r.destination_label} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="flex items-center gap-1"><Clock className="size-3.5" />{formatDeparture(r.departure_at)}</span>
          <span className="flex items-center gap-1"><Users className="size-3.5" />{r.participation === "join" ? `needs ${r.seats_total} seat(s)` : `${r.seats_available}/${r.seats_total} seats free`}</span>
          <span>{r.fare_label}</span>
        </div>
      </div>
      {!open ? (
        <p data-testid="shared-ride-closed" className="text-sm text-slate-400">This ride is no longer taking travellers.</p>
      ) : (
        <>
          <Show when="signed-in"><SignedInInterest id={id} /></Show>
          <Show when="signed-out">
            <SignInButton forceRedirectUrl={`/ride/${id}`}>
              <button data-testid="shared-ride-sign-in-button" className="h-12 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 font-semibold text-white">
                Sign in — I'm Interested, Let's Go Together
              </button>
            </SignInButton>
          </Show>
        </>
      )}
    </div>
  );
}
