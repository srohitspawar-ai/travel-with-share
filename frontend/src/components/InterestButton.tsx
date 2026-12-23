import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage, badgeLabel } from "@/lib/format";
import type { Connection, InterestCreate, Participation, Ride } from "@/lib/types";

const VEHICLES: Participation[] = ["booked", "own_car"];

/** Mirrors backend lib/matching.pair_allowed. */
export function pairAllowed(a: Participation, b: Participation): boolean {
  if (a === "join") return b !== "join";
  if (VEHICLES.includes(a)) return b === "will_book" || b === "join";
  return true;
}

export default function InterestButton({ ride, fromRideId, testId }: { ride: Ride; fromRideId?: string; testId: string }) {
  const { user } = useUser();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [choice, setChoice] = useState<string>(fromRideId ?? "auto");
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine"), enabled: open && !fromRideId });
  const usable = (mine.data ?? []).filter((r) => r.status === "active" && pairAllowed(r.participation, ride.participation));
  const autoAs: Participation = ride.participation === "join" ? "will_book" : "join";

  const send = useMutation({
    mutationFn: (body: InterestCreate) => apiPost<Connection>("/connections/interest", body),
    onSuccess: (c) => {
      toast.success(`Interest sent to ${ride.owner_name} — you'll be alerted when they reply`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["matches"] });
      navigate(`/requests/${c.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send your interest")),
  });

  const name = user?.firstName || user?.fullName || user?.primaryEmailAddress?.emailAddress.split("@")[0] || "Traveller";

  return (
    <>
      <Button
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="h-11 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 font-semibold text-white hover:from-indigo-400 hover:to-sky-400"
      >
        <Sparkles className="size-4" /> I'm Interested – Let's Go Together
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-slate-800 bg-[#111827]" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Travel together with {ride.owner_name}?</DialogTitle>
            <DialogDescription>
              {ride.owner_name} {badgeLabel(ride.participation, ride.vehicle_type).toLowerCase()}. If they accept, you can chat, agree a pickup point and the fare before confirming.
            </DialogDescription>
          </DialogHeader>
          {!fromRideId && (
            <div className="space-y-2" data-testid="interest-ride-options">
              <p className="text-xs text-slate-400">Send as</p>
              <button type="button" data-testid="interest-option-auto" onClick={() => setChoice("auto")} className={cn("w-full rounded-xl border p-3 text-left text-sm", choice === "auto" ? "border-sky-500 bg-sky-500/10 text-sky-100" : "border-slate-700 text-slate-300")}>
                <b>{autoAs === "join" ? "Join this ride" : "I'll book a cab for us"}</b>
                <span className="block text-xs text-slate-400">Same route and time as {ride.owner_name}'s broadcast</span>
              </button>
              {usable.map((r) => (
                <button key={r.id} type="button" data-testid={`interest-option-${r.id}`} onClick={() => setChoice(r.id)} className={cn("w-full rounded-xl border p-3 text-left text-sm", choice === r.id ? "border-sky-500 bg-sky-500/10 text-sky-100" : "border-slate-700 text-slate-300")}>
                  <b>My broadcast: {r.pickup.label.split(",")[0]} → {r.destination.label.split(",")[0]}</b>
                  <span className="block text-xs text-slate-400">{badgeLabel(r.participation, r.vehicle_type)}</span>
                </button>
              ))}
            </div>
          )}
          <Textarea data-testid="interest-message-input" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} placeholder="e.g. Landing 10:40 at T1, one cabin bag" className="border-slate-700 bg-slate-900" />
          <DialogFooter>
            <Button
              data-testid="interest-send-button"
              disabled={send.isPending}
              onClick={() =>
                send.mutate({ to_ride_id: ride.id, from_ride_id: choice === "auto" ? null : choice, owner_name: name, message: message.trim() || null })
              }
              className="bg-indigo-500 text-white hover:bg-indigo-400"
            >
              {send.isPending && <Loader2 className="size-4 animate-spin" />} Send interest
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
