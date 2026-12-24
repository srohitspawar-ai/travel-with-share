import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPatch } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Ride } from "@/lib/types";

/** Ride owner only: reached early, so finish now and be free to publish the next ride. */
export default function FinishRide({ rideId, testId }: { rideId: string; testId: string }) {
  const qc = useQueryClient();
  const finish = useMutation({
    mutationFn: () => apiPatch<Ride>(`/rides/${rideId}`, { status: "completed" }),
    onSuccess: () => {
      toast.success("Ride finished. You can publish another ride now.");
      for (const key of ["rides", "connections", "connection"]) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(errorMessage(e, "Could not finish the ride")),
  });
  return (
    <Button
      type="button"
      data-testid={testId}
      disabled={finish.isPending}
      onClick={() => window.confirm("Have you reached? This finishes the ride for everyone, and chat closes.") && finish.mutate()}
      className="h-12 w-full bg-emerald-500 text-base font-semibold text-white hover:bg-emerald-400"
    >
      <CheckCircle2 className="size-5" /> I have reached, finish ride
    </Button>
  );
}
