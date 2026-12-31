import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Clock, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONN_STATUS_STYLE, EmptyState, RouteLines, StatusPill } from "@/components/RideCard";
import { rideState } from "@/components/RideTime";
import { apiGet, apiPost } from "@/lib/api";
import { CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import { useMyId } from "@/lib/useMyId";
import type { Connection, LiveConnection, NotificationList } from "@/lib/types";

export function useConnectionAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "decline" | "cancel" }) => apiPost<Connection>(`/connections/${id}/${action}`),
    onSuccess: (c, { action }) => {
      toast.success(action === "accept" ? "Ride confirmed" : action === "decline" ? "Request declined" : "Request cancelled");
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["connection", c.id] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["matches"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** What is happening now, in plain words. */
function nowText(c: LiveConnection, departure: string) {
  const now = c.status === "confirmed" ? rideState(c) : null;
  if (now) return now.phase === "going" ? `${now.text} · reaches ${new Date(now.arrives).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : now.text;
  const min = Math.round((new Date(departure).getTime() - Date.now()) / 60_000);
  const gap = Math.abs(min);
  const length = gap < 60 ? `${gap} min` : gap < 1440 ? `${Math.floor(gap / 60)} h ${gap % 60} min` : `${Math.round(gap / 1440)} days`;
  if (gap < 1) return "Leaving now";
  return min > 0 ? `Leaves in ${length}` : `Leaving time was ${length} ago`;
}

function ConnectionCard({ c, incoming, message }: { c: LiveConnection; incoming: boolean; /** Newest message, not read yet. */ message?: string }) {
  const act = useConnectionAction();
  const other = incoming ? c.requester_name : c.host_name;
  const theirRide = incoming ? c.from_ride : c.to_ride;

  return (
    <div data-testid={`connection-card-${c.id}`} className="space-y-3 rounded-2xl border border-slate-800 bg-panel p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-white">
          {c.status === "confirmed" ? `Your ride with ${other}` : incoming ? `${other} wants to join your ride` : `You asked ${other}`}
        </p>
        <StatusPill testId={`connection-status-${c.id}`} className={CONN_STATUS_STYLE[c.status]}>{CONNECTION_STATUS_LABELS[c.status]}</StatusPill>
      </div>
      <div>
        <p className="mb-1 text-[11px] tracking-wide text-slate-500 uppercase">{incoming ? `${other}'s route` : `${other}'s ride`}</p>
        <RouteLines pickup={theirRide.pickup_label} destination={theirRide.destination_label} />
      </div>
      <p className="text-xs text-slate-400">
        {formatDeparture(theirRide.departure_at)}
      </p>
      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        <span data-testid={`connection-now-${c.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-2.5 py-1 text-sky-200"><Clock className="size-3.5" /> {nowText(c, theirRide.departure_at)}</span>
      </div>
      {message && <p data-testid={`connection-message-${c.id}`} className="flex items-center gap-2 rounded-xl bg-slate-900 p-3 text-white"><span className="shrink-0 rounded-xl bg-rose-600 px-2 py-0.5 text-sm font-bold">New</span><span className="truncate">{message}</span></p>}
      {c.message && c.status === "pending" && <p className="rounded-lg bg-slate-900 p-2.5 text-sm text-slate-300">“{c.message}”</p>}
      {c.fare_proposal && (
        <p className="text-xs text-slate-400">
          Proposed fare: <span className="font-mono text-slate-200">{formatMoney(c.fare_proposal.result.total, c.currency)}</span> total by {c.fare_proposal.proposed_by_name}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {incoming && c.status === "pending" && (
          <>
            <Button data-testid={`connection-accept-${c.id}`} disabled={act.isPending} onClick={() => act.mutate({ id: c.id, action: "accept" })} className="h-10 flex-1 bg-emerald-500 text-white hover:bg-emerald-400">
              <Check className="size-4" /> Accept
            </Button>
            <Button data-testid={`connection-decline-${c.id}`} disabled={act.isPending} variant="outline" onClick={() => act.mutate({ id: c.id, action: "decline" })} className="h-10 flex-1 border-slate-700">
              <X className="size-4" /> Decline
            </Button>
          </>
        )}
        {(c.status === "accepted" || c.status === "confirmed") && (
          <>
            <Link to={`/requests/${c.id}?chat=1`} data-testid={`connection-chat-${c.id}`} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 font-semibold text-white transition-colors hover:bg-sky-500"><MessageCircle className="size-5" /> Chat</Link>
            <Link to={`/requests/${c.id}`} data-testid={`connection-open-fare-${c.id}`} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-slate-600 font-semibold text-white transition-colors hover:bg-slate-800">Ride details</Link>
          </>
        )}
        {!incoming && c.status === "pending" && (
          <Button data-testid={`connection-cancel-${c.id}`} disabled={act.isPending} variant="outline" onClick={() => act.mutate({ id: c.id, action: "cancel" })} className="h-10 border-slate-700">
            Withdraw request
          </Button>
        )}
      </div>
    </div>
  );
}

export default function Requests() {
  const me = useMyId();
  const alerts = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<NotificationList>("/notifications"), refetchInterval: 15_000 });
  const newest = (id: string) => alerts.data?.items.find((n) => n.kind === "message" && !n.read && n.link.split("?")[0] === `/requests/${id}`)?.body;
  const q = useQuery({ queryKey: ["connections", "live"], queryFn: () => apiGet<LiveConnection[]>("/connections/live"), refetchInterval: 15_000 });
  // The server leaves out everything that is over, cancelled or declined.
  // One list: people waiting for my answer first, then my confirmed rides, then what I wait for.
  const turn = (c: LiveConnection) => (c.status === "confirmed" ? 1 : c.host_id === me ? 0 : 2);
  const shown = [...(q.data ?? [])].sort((a, b) => turn(a) - turn(b));

  return (
    <div className="space-y-4" data-testid="requests-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">Requests and chat</h1>
        <p className="text-sm text-slate-400">Rides going on now. Finished ones are in My rides → Past.</p>
      </div>
      {q.isError && <p className="text-sm text-rose-300">Could not load requests right now.</p>}
      {q.data && !shown.length && (
        <EmptyState testId="requests-empty" title="No requests now" body="When someone asks to join your ride, or you ask to join theirs, it shows here." cta={{ to: "/find", label: "Find a ride" }} />
      )}
      <div className="space-y-3">{shown.map((c) => <ConnectionCard key={c.id} c={c} incoming={c.host_id === me} message={newest(c.id)} />)}</div>
    </div>
  );
}
