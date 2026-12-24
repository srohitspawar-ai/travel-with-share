import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Check, Clock, MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CONN_STATUS_STYLE, EmptyState, RouteLines, StatusPill } from "@/components/RideCard";
import { apiGet, apiPost } from "@/lib/api";
import { CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import type { Connection, LiveConnection } from "@/lib/types";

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
  if (c.started) return "Ride started · on the way";
  const min = Math.round((new Date(departure).getTime() - Date.now()) / 60_000);
  const gap = Math.abs(min);
  const length = gap < 60 ? `${gap} min` : gap < 1440 ? `${Math.floor(gap / 60)} h ${gap % 60} min` : `${Math.round(gap / 1440)} days`;
  if (gap < 1) return "Leaving now";
  return min > 0 ? `Leaves in ${length}` : `Leaving time was ${length} ago`;
}

function ConnectionCard({ c, incoming, me }: { c: LiveConnection; incoming: boolean; me: string }) {
  const act = useConnectionAction();
  const other = incoming ? c.requester_name : c.host_name;
  const theirRide = incoming ? c.from_ride : c.to_ride;
  const needsMyAgreement = c.status === "accepted" && c.fare_proposal && !c.fare_agreed_by.includes(me);

  return (
    <div data-testid={`connection-card-${c.id}`} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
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
        {c.partner_live && (
          <Link to={`/requests/${c.id}`} data-testid={`connection-live-${c.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-emerald-300"><MapPin className="size-3.5" /> {other} is live on the map</Link>
        )}
      </div>
      {c.message && <p className="rounded-lg bg-slate-900 p-2.5 text-sm text-slate-300">“{c.message}”</p>}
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
          <Link to={`/requests/${c.id}`} data-testid={`connection-open-fare-${c.id}`} className="flex h-10 flex-1 items-center justify-center rounded-lg bg-sky-500 text-sm font-semibold text-white transition-colors hover:bg-sky-400">
            {c.status === "confirmed" ? "View confirmed ride" : needsMyAgreement ? "Review proposed fare" : "Agree on fare"}
          </Link>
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
  const { user } = useUser();
  const me = user?.id ?? "";
  const q = useQuery({ queryKey: ["connections", "live"], queryFn: () => apiGet<LiveConnection[]>("/connections/live"), refetchInterval: 15_000 });
  // The server leaves out everything that is over, cancelled or declined.
  const shown = q.data ?? [];
  const incoming = shown.filter((c) => c.host_id === me);
  const outgoing = shown.filter((c) => c.requester_id === me);

  const list = (items: LiveConnection[], inc: boolean) =>
    q.isError ? (
      <p className="text-sm text-rose-300">Could not load requests right now.</p>
    ) : q.data && items.length === 0 ? (
      <EmptyState
        testId={inc ? "requests-incoming-empty" : "requests-outgoing-empty"}
        title={inc ? "No incoming requests" : "No requests sent"}
        body={inc ? "When a matching traveller asks to share your ride, it appears here." : "Find a matching traveller and send a ride request."}
        cta={inc ? undefined : { to: "/matches", label: "See matches" }}
      />
    ) : (
      <div className="space-y-3">{items.map((c) => <ConnectionCard key={c.id} c={c} incoming={inc} me={me} />)}</div>
    );

  return (
    <div className="space-y-4" data-testid="requests-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">Ride requests</h1>
        <p className="text-sm text-slate-400">Only rides still going on. Finished ones are in My rides → Past.</p>
      </div>
      <Tabs defaultValue="incoming">
        <TabsList className="w-full">
          <TabsTrigger value="incoming" data-testid="requests-tab-incoming" className="flex-1">Incoming ({incoming.length})</TabsTrigger>
          <TabsTrigger value="outgoing" data-testid="requests-tab-outgoing" className="flex-1">Sent ({outgoing.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="incoming" className="pt-3">{list(incoming, true)}</TabsContent>
        <TabsContent value="outgoing" className="pt-3">{list(outgoing, false)}</TabsContent>
      </Tabs>
    </div>
  );
}
