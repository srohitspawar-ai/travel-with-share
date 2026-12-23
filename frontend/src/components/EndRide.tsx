import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flag, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";

/** Ride owner or joiner taps this on reaching. Two taps, so it isn't ended by mistake. */
export default function EndRide({ connectionId }: { connectionId: string }) {
  const qc = useQueryClient();
  const [sure, setSure] = useState(false);
  const end = useMutation({
    mutationFn: () => apiPost(`/connections/${connectionId}/complete`),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Ride completed");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not end the ride")),
  });
  return (
    <Button
      type="button"
      data-testid="end-ride-button"
      disabled={end.isPending}
      onClick={() => (sure ? end.mutate() : setSure(true))}
      className="h-14 w-full bg-emerald-500 text-base font-bold text-white hover:bg-emerald-400"
    >
      {end.isPending ? <Loader2 className="size-5 animate-spin" /> : <Flag className="size-5" />}
      {sure ? "Tap again to end the ride" : "Reached — End ride"}
    </Button>
  );
}
