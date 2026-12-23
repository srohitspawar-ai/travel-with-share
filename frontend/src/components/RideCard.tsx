import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiDelete, apiGet, apiPatch } from "@/lib/api";
import { ArrowRight, Car, Clock, EllipsisVertical, MapPin, Plane, ShieldCheck, Star, TrainFront, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { errorMessage, formatDeparture, formatKm, formatMoney, PARTICIPATION, PLACE_TYPE_LABELS, vehicleLabel } from "@/lib/format";
import type { ConnectionStatus, Ride, RideStatus } from "@/lib/types";

const RIDE_STATUS_STYLE: Record<RideStatus, string> = {
  active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  full: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  completed: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  cancelled: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export const CONN_STATUS_STYLE: Record<ConnectionStatus, string> = {
  pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  accepted: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  confirmed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  declined: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  cancelled: "bg-slate-500/15 text-slate-400 border-slate-500/30",
};

export function StatusPill({ className, children, testId }: { className: string; children: React.ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", className)}>
      {children}
    </span>
  );
}

export function RouteLines({ pickup, destination, pickupType, destType }: { pickup: string; destination: string; pickupType?: string; destType?: string }) {
  return (
    <div className="relative space-y-2 pl-5">
      <span className="absolute top-1.5 bottom-1.5 left-[5px] w-px bg-slate-700" />
      <div className="relative">
        <span className="absolute top-1.5 -left-5 size-2.5 rounded-full bg-sky-500 ring-2 ring-slate-950" />
        <p className="line-clamp-1 text-sm text-slate-100">{pickup}</p>
        {pickupType && <p className="text-[11px] text-slate-500">{pickupType}</p>}
      </div>
      <div className="relative">
        <span className="absolute top-1.5 -left-5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-950" />
        <p className="line-clamp-1 text-sm text-slate-100">{destination}</p>
        {destType && <p className="text-[11px] text-slate-500">{destType}</p>}
      </div>
    </div>
  );
}

export function fareLabel(r: Pick<Ride, "participation" | "booked_fare" | "estimated_fare" | "fuel_cost_per_km" | "vehicle_type" | "currency">): string {
  if (r.participation === "own_car") return `${r.vehicle_type === "bike" ? "Bike" : "Car"} · Fuel ${formatMoney(r.fuel_cost_per_km ?? 0, r.currency)}/km`;
  if (r.participation === "will_book") return `Est. fare ~${formatMoney(r.estimated_fare ?? 0, r.currency)}`;
  if (r.participation === "join") return "Will share the fare";
  return `Booked fare ${formatMoney(r.booked_fare ?? 0, r.currency)}`;
}

export function ParticipationBadge({ participation, testId }: { participation: Ride["participation"]; testId?: string }) {
  const p = PARTICIPATION[participation];
  return <StatusPill testId={testId} className={p.style}>{p.badge}</StatusPill>;
}

/** ⋮ menu, shown only to the ride owner. The backend checks ownership again. */
function OwnerMenu({ ride }: { ride: Ride }) {
  const { user } = useUser();
  const qc = useQueryClient();
  // Ask the backend which rides are mine: the app's user id can differ from the Clerk id.
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine"), enabled: !!user });
  const change = useMutation({
    mutationFn: (kind: "cancel" | "delete") =>
      kind === "cancel" ? apiPatch(`/rides/${ride.id}`, { status: "cancelled" }) : apiDelete(`/rides/${ride.id}`),
    onSuccess: (_, kind) => {
      toast.success(kind === "cancel" ? "Ride cancelled" : "Ride deleted");
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!user || !mine.data?.some((r) => r.id === ride.id)) return null;
  const open = ride.status === "active" || ride.status === "full";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Ride options" data-testid={`ride-menu-${ride.id}`} disabled={change.isPending} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800">
        <EllipsisVertical className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem disabled={!open} onClick={() => window.confirm("Cancel this ride? Travellers will be told.") && change.mutate("cancel")}>Cancel Ride</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => window.confirm("Delete this ride? This removes it from your list too.") && change.mutate("delete")}>Delete Ride</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function RideCard({ ride, action, testId, invite = false }: { ride: Ride; action?: React.ReactNode; testId?: string; invite?: boolean }) {
  return (
    <div data-testid={testId} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      {invite && <p data-testid={`${testId}-invite`} className="font-heading text-sm font-bold text-white">“{PARTICIPATION[ride.participation].invite}”</p>}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-slate-800 text-sm font-bold text-slate-200">{ride.owner_name.slice(0, 1).toUpperCase()}</span>
          <div>
            <p className="text-sm font-semibold text-white">
              {ride.owner_name}
              {ride.owner_rating != null && (
                <span data-testid={testId ? `${testId}-rating` : undefined} className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-amber-300">
                  <Star className="size-3 fill-amber-300" /> {ride.owner_rating} ({ride.owner_rating_count})
                </span>
              )}
            </p>
            <p className="flex items-center gap-1 text-[11px] text-slate-400">
              <Car className="size-3" /> {vehicleLabel(ride.participation, ride.mode)}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-1">
        <div className="flex flex-col items-end gap-1">
          <ParticipationBadge participation={ride.participation} testId={testId ? `${testId}-participation` : undefined} />
          {ride.status !== "active" && <StatusPill className={RIDE_STATUS_STYLE[ride.status]}>{ride.status === "full" ? (ride.participation === "join" ? "ride found" : "full") : ride.status}</StatusPill>}
        </div>
        <OwnerMenu ride={ride} />
        </div>
      </div>
      <RouteLines
        pickup={ride.pickup.label}
        destination={ride.destination.label}
        pickupType={PLACE_TYPE_LABELS[ride.pickup.place_type]}
        destType={PLACE_TYPE_LABELS[ride.destination.place_type]}
      />
      {ride.women_only && (
        <p data-testid={testId ? `${testId}-women-only` : undefined} className="flex items-center gap-1.5 text-xs font-medium text-fuchsia-300">
          <ShieldCheck className="size-3.5" /> Women-only ride
        </p>
      )}
      {ride.arrival && (
        <p data-testid={`ride-arrival-${ride.id}`} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-indigo-500/10 px-2.5 py-1.5 text-xs text-indigo-200">
          {ride.arrival.kind === "flight" ? <Plane className="size-3.5" /> : <TrainFront className="size-3.5" />}
          {ride.arrival.kind === "flight" ? "Flight" : "Train"} {ride.arrival.number} arrives {formatDeparture(ride.arrival.arrival_at)}
          {ride.arrival.source === "live" && " (live)"}
          {ride.visible_from && new Date(ride.visible_from) > new Date() && <span className="text-indigo-300">· broadcasts at landing</span>}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="flex items-center gap-1"><Clock className="size-3.5" />{formatDeparture(ride.departure_at)}</span>
        <span className="flex items-center gap-1"><MapPin className="size-3.5" />{formatKm(ride.route.distance_km)}{ride.route.source === "estimate" && " (est.)"}</span>
        <span className="flex items-center gap-1"><Users className="size-3.5" />{ride.participation === "join" ? `needs ${ride.seats_total} seat${ride.seats_total > 1 ? "s" : ""}` : `${ride.seats_available}/${ride.seats_total} seats free`}</span>
        <span>{fareLabel(ride)}</span>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, body, cta, testId }: { title: string; body: string; cta?: { to: string; label: string }; testId?: string }) {
  return (
    <div data-testid={testId} className="rounded-2xl border border-dashed border-slate-700 p-6 text-center">
      <p className="font-heading font-semibold text-white">{title}</p>
      <p className="mt-1 text-sm text-slate-400">{body}</p>
      {cta && (
        <Link to={cta.to} className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-400">
          {cta.label} <ArrowRight className="size-4" />
        </Link>
      )}
    </div>
  );
}
