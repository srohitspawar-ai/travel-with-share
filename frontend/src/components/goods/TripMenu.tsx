import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, MoreVertical, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiDelete } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Trip } from "@/lib/goods";

/** ⋮ menu on my own goods trips. The API checks ownership again. */
export default function TripMenu({ trip }: { trip: Trip }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<"cancel" | "delete" | null>(null);
  const run = useMutation({
    mutationFn: (action: "cancel" | "delete") => apiDelete(`/goods/trips/${trip.id}${action === "delete" ? "?remove=true" : ""}`),
    onSuccess: (_, action) => {
      toast.success(action === "delete" ? "Trip deleted" : "Trip cancelled");
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["goods"] });
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(errorMessage(e));
    },
  });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Trip options" data-testid={`trip-menu-${trip.id}`} className="-mt-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white">
          <MoreVertical className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {trip.status === "open" && !trip.over && (
            <DropdownMenuItem data-testid={`trip-cancel-${trip.id}`} onClick={() => setConfirm("cancel")}>
              <Ban /> Cancel trip
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-testid={`trip-delete-${trip.id}`} variant="destructive" onClick={() => setConfirm("delete")}>
            <Trash2 /> Delete trip
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogTitle>{confirm === "delete" ? "Delete this trip?" : "Cancel this trip?"}</DialogTitle>
          <DialogDescription>
            {confirm === "delete"
              ? "Nobody will see it, and it is removed from your list too. Open parcel requests are cancelled."
              : "Others will no longer see it, and open parcel requests are cancelled. You can still find it in Past."}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Keep trip</Button>
            <Button data-testid={`trip-confirm-${trip.id}`} variant="destructive" disabled={run.isPending} onClick={() => confirm && run.mutate(confirm)}>
              {confirm === "delete" ? "Delete trip" : "Cancel trip"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
