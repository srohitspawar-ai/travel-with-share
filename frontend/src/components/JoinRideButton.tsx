import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { toast } from "sonner";
import { Hand, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiPost } from "@/lib/api";
import { errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import type { Connection, InterestCreate, Place, RideSearchResult } from "@/lib/types";

export const JOIN_EN = "Can I Join You?";
export const JOIN_MR = "तुमच्यासोबत येऊ का?";

/** "Can I Join You?" — a join request from search. No booking or vehicle needed. */
export default function JoinRideButton({ result, from, to, seats, testId }: { result: RideSearchResult; from: Place | null; to: Place | null; seats: number; testId: string }) {
  const { user } = useUser();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ride = result.ride;
  const [message, setMessage] = useState(`Hi ${ride.owner_name}, can I join you${from ? ` from ${from.label.split(",")[0]}` : ""}?`);
  const name = user?.firstName || user?.fullName || user?.primaryEmailAddress?.emailAddress.split("@")[0] || "Traveller";

  const send = useMutation({
    mutationFn: (body: InterestCreate) => apiPost<Connection>("/connections/interest", body),
    onSuccess: (c) => {
      toast.success(`Request sent to ${ride.owner_name} — you'll be alerted when they reply`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["ride-search"] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      navigate(`/requests/${c.id}`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send your request")),
  });

  return (
    <>
      <Button
        data-testid={testId}
        onClick={() => setOpen(true)}
        className="h-auto w-full flex-col gap-0 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-500 py-2.5 font-semibold text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.99]"
      >
        <span className="flex items-center gap-2 text-base"><Hand className="size-4" /> {JOIN_EN}</span>
        <span className="text-sm font-medium text-white/90">{JOIN_MR}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-slate-800 bg-[#111827]" data-testid={`${testId}-dialog`}>
          <DialogHeader>
            <DialogTitle>{JOIN_EN} · {JOIN_MR}</DialogTitle>
            <DialogDescription>
              Ask {ride.owner_name} to share the ride on {formatDeparture(ride.departure_at)}. They can accept or decline; once they accept, the ride is confirmed
              and you can chat. Your phone number is shared only if you both agree.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-sm text-slate-300">
            <p><span className="text-slate-500">You get on at </span>{(from ?? ride.pickup).label}</p>
            <p><span className="text-slate-500">You get off at </span>{(to ?? ride.destination).label}</p>
            <p>
              <span className="text-slate-500">Seats </span>{seats}
              {result.share_cost_per_seat != null && (
                <span className="text-slate-500"> · expected share </span>
              )}
              {result.share_cost_per_seat != null && <b className="font-mono text-emerald-300">{formatMoney(result.share_cost_per_seat * seats, ride.currency)}</b>}
            </p>
          </div>
          <Textarea data-testid={`${testId}-message`} value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} className="min-h-20 border-slate-700 bg-slate-900" />
          <DialogFooter>
            <Button variant="outline" data-testid={`${testId}-cancel`} onClick={() => setOpen(false)}>Not now</Button>
            <Button
              data-testid={`${testId}-send`}
              disabled={send.isPending}
              className="bg-emerald-500 text-white hover:bg-emerald-400"
              onClick={() => send.mutate({ to_ride_id: ride.id, owner_name: name, message: message.trim() || null, pickup: from, destination: to, seats })}
            >
              {send.isPending && <Loader2 className="size-4 animate-spin" />} Send request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
