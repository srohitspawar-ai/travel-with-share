import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { apiGet } from "@/lib/api";
import { formatDeparture } from "@/lib/format";
import type { Connection, Participation } from "@/lib/types";

const SHARED = ["accepted", "confirmed"];

function partnerRole(partner: Participation, me: Participation) {
  if (partner === "own_car") return "Driver";
  if (me === "own_car" || partner === "join") return "Passenger";
  if (me === "join") return "Cab host";
  return "Co-traveller";
}

/** Rides shared with another traveller, as passenger or driver. */
export default function ConnectedRides() {
  const { user } = useUser();
  const me = user?.id;
  const q = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 30_000 });
  const shared = (q.data ?? []).filter((c) => SHARED.includes(c.status));

  return (
    <section className="space-y-2" data-testid="connected-rides">
      <h2 className="font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase">Connected rides</h2>
      {q.isError && <p className="text-sm text-rose-300">Could not load your connected rides.</p>}
      {q.data && shared.length === 0 && <p data-testid="connected-rides-empty" className="text-sm text-slate-400">No connected rides yet. Once a request is accepted, your ride partner appears here.</p>}
      {shared.map((c) => {
        const isHost = c.host_id === me;
        const name = isHost ? c.requester_name : c.host_name;
        const role = partnerRole((isHost ? c.from_ride : c.to_ride).participation, (isHost ? c.to_ride : c.from_ride).participation);
        const ride = c.to_ride;
        const route = `${ride.pickup_label.split(",")[0]} → ${ride.destination_label.split(",")[0]}`;
        return (
          <div key={c.id} data-testid={`connected-ride-${c.id}`} className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-heading font-bold text-white">{name}</p>
                <p className="text-xs text-slate-400">Your ride partner · {role}</p>
              </div>
              <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs text-emerald-200">{c.status === "confirmed" ? "Confirmed" : "Accepted"}</span>
            </div>
            <p className="text-sm text-slate-300">{route} · {formatDeparture(ride.departure_at)}</p>
            <Link to={`/requests/${c.id}`} data-testid={`connected-ride-chat-${c.id}`} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-sky-500 text-sm font-semibold text-white transition-colors hover:bg-sky-400">
              <MessageCircle className="size-4" /> Chat with {name.split(" ")[0]}
            </Link>
          </div>
        );
      })}
    </section>
  );
}
