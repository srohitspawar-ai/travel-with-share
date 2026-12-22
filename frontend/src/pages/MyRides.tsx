import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import RideCard, { EmptyState } from "@/components/RideCard";
import ProfileCard from "@/components/ProfileCard";
import DeleteAccountCard from "@/components/DeleteAccountCard";
import ShareRideButton from "@/components/ShareRideButton";
import { apiGet, apiPatch } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Ride, RideUpdate } from "@/lib/types";

export default function MyRides() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: RideUpdate }) => apiPatch<Ride>(`/rides/${id}`, body),
    onSuccess: (r) => {
      toast.success(r.status === "cancelled" ? "Ride cancelled" : "Ride marked completed");
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="space-y-4" data-testid="my-rides-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">My rides</h1>
        <p className="text-sm text-slate-400">Everything you've broadcast.</p>
      </div>
      <ProfileCard />
      {q.isError && <p className="text-sm text-rose-300">Could not load your rides.</p>}
      {q.data && q.data.length === 0 && <EmptyState testId="my-rides-empty" title="No rides yet" body="Broadcast your first ride to start matching." cta={{ to: "/broadcast", label: "Broadcast a ride" }} />}
      <div className="space-y-3">
        {q.data?.map((r) => (
          <RideCard
            key={r.id}
            ride={r}
            testId={`my-ride-${r.id}`}
            action={
              r.status === "active" || r.status === "full" ? (
                <div className="space-y-2">
                {r.status === "active" && <ShareRideButton id={r.id} participation={r.participation} from={r.pickup.label} to={r.destination.label} testId={`my-ride-share-${r.id}`} />}
                <div className="flex gap-2">
                  <Link to={`/matches?ride=${r.id}`} data-testid={`my-ride-matches-${r.id}`} className="flex h-10 flex-1 items-center justify-center rounded-lg bg-emerald-500 text-sm font-semibold text-white transition-colors hover:bg-emerald-400">Matches</Link>
                  <Button data-testid={`my-ride-complete-${r.id}`} variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: r.id, body: { status: "completed" } })} className="h-10 border-slate-700">Completed</Button>
                  <Button data-testid={`my-ride-cancel-${r.id}`} variant="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: r.id, body: { status: "cancelled" } })} className="h-10 text-rose-300">Cancel</Button>
                </div>
                </div>
              ) : undefined
            }
          />
        ))}
      </div>
      <DeleteAccountCard />
    </div>
  );
}
