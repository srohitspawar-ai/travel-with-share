import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Share, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { rideShareUrl } from "@/components/ShareRideButton";
import { apiPost } from "@/lib/api";
import { errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import type { Ride } from "@/lib/types";

const REASONS = ["This ride looks fake", "Wrong price or details", "Asks for money in advance", "Bad behaviour"];

/** For someone looking at another person's ride: report it, or send it to a friend. */
export default function RideActions({ ride }: { ride: Ride }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const report = useMutation({
    mutationFn: () => apiPost(`/rides/${ride.id}/report`, { reason: reason.trim() }),
    onSuccess: () => {
      toast.success("Report sent. Thank you.");
      setOpen(false);
      setReason("");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send the report")),
  });
  const share = async () => {
    const url = rideShareUrl(ride.id);
    const price = ride.seat_price != null ? `, ${formatMoney(ride.seat_price, ride.currency)} per seat` : "";
    const text = `Ride ${ride.pickup.label.split(",")[0]} → ${ride.destination.label.split(",")[0]}, ${formatDeparture(ride.departure_at)}${price}`;
    try {
      if (navigator.share) return await navigator.share({ title: "Ride on Travel With Share", text, url });
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast.success("Ride link copied. Paste it in WhatsApp.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Could not share this ride");
    }
  };
  const link = "flex min-h-11 items-center gap-3 text-sm font-semibold text-sky-400 hover:text-sky-300";
  return (
    <div className="border-t border-slate-800 pt-2">
      <button type="button" data-testid={`ride-report-${ride.id}`} onClick={() => setOpen(true)} className={link}><TriangleAlert className="size-5" /> Report ride</button>
      <button type="button" data-testid={`ride-share-${ride.id}`} onClick={share} className={link}><Share className="size-5" /> Share ride</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-slate-800 bg-[#111827]" data-testid="ride-report-dialog">
          <DialogHeader>
            <DialogTitle>Report ride</DialogTitle>
            <DialogDescription>What is wrong? The ride owner will not know who reported.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {REASONS.map((r) => (
              <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`flex min-h-11 w-full items-center rounded-xl border px-3 text-left text-sm ${reason === r ? "border-sky-500 bg-sky-500/15 text-white" : "border-slate-700 text-slate-300"}`}>{r}</button>
            ))}
            <Input data-testid="ride-report-reason" value={REASONS.includes(reason) ? "" : reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Something else" className="h-11 border-slate-700 bg-slate-900" />
            <Button data-testid="ride-report-send" disabled={reason.trim().length < 3 || report.isPending} onClick={() => report.mutate()} className="h-12 w-full bg-rose-600 text-base text-white hover:bg-rose-500">Send report</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
