import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CONN_STATUS_STYLE, EmptyState, RouteLines, StatusPill } from "@/components/RideCard";
import { apiGet, apiPost } from "@/lib/api";
import { CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatKm, formatMoney } from "@/lib/format";
import type { Connection } from "@/lib/types";

export function useConnectionAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "decline" | "cancel" }) => apiPost<Connection>(`/connections/${id}/${action}`),
    onSuccess: (c, { action }) => {
      toast.success(action === "accept" ? "Accepted — now agree on the fare" : action === "decline" ? "Request declined" : "Request cancelled");
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["connection", c.id] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["matches"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

function ConnectionCard({ c, incoming, me }: { c: Connection; incoming: boolean; me: string }) {
  const act = useConnectionAction();
  const other = incoming ? c.requester_name : c.host_name;
  const theirRide = incoming ? c.from_ride : c.to_ride;
  const needsMyAgreement = c.status === "accepted" && c.fare_proposal && !c.fare_agreed_by.includes(me);

  return (
    <div data-testid={`connection-card-${c.id}`} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-white">
          {incoming ? `${other} wants to share your ride` : `You asked ${other}`}
        </p>
        <StatusPill testId={`connection-status-${c.id}`} className={CONN_STATUS_STYLE[c.status]}>{CONNECTION_STATUS_LABELS[c.status]}</StatusPill>
      </div>
      <div>
        <p className="mb-1 text-[11px] tracking-wide text-slate-500 uppercase">{incoming ? `${other}'s route` : `${other}'s ride`}</p>
        <RouteLines pickup={theirRide.pickup_label} destination={theirRide.destination_label} />
      </div>
      <p className="text-xs text-slate-400">
        {formatDeparture(theirRide.departure_at)} · overlap {Math.round(c.breakdown.route_overlap_pct)}% · detour {formatKm(c.breakdown.detour_km)} · score {Math.round(c.breakdown.score)}
      </p>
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
  const q = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 20_000 });
  const incoming = (q.data ?? []).filter((c) => c.status !== "declined" && c.host_id === me);
  const outgoing = (q.data ?? []).filter((c) => c.status !== "declined" && c.requester_id === me);

  const list = (items: Connection[], inc: boolean) =>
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
        <p className="text-sm text-slate-400">Both travellers accept and agree on the fare before a ride is confirmed.</p>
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
