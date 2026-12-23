import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, MoreVertical, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useProfile } from "@/components/ProfileCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiDelete, apiPatch } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Ride } from "@/lib/types";

/** Owner-only ⋮ menu. The API checks ownership again. */
export default function RideMenu({ ride }: { ride: Ride }) {
  // The profile carries the server's user id, which can differ from the Clerk id.
  const me = useProfile().data?.user_id;
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<"cancel" | "delete" | null>(null);
  const run = useMutation({
    mutationFn: async (action: "cancel" | "delete") => {
      if (action === "delete") await apiDelete(`/rides/${ride.id}`);
      else await apiPatch<Ride>(`/rides/${ride.id}`, { status: "cancelled" });
    },
    onSuccess: (_, action) => {
      toast.success(action === "delete" ? "Ride deleted" : "Ride cancelled");
      setConfirm(null);
      for (const key of ["rides", "ride", "connections", "matches", "ride-search"]) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!me || me !== ride.owner_id) return null;
  const open = ride.status === "active" || ride.status === "full";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Ride options" data-testid={`ride-menu-${ride.id}`} className="-mt-1 -mr-2 flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white">
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {open && (
            <DropdownMenuItem data-testid={`ride-cancel-${ride.id}`} onClick={() => setConfirm("cancel")}>
              <Ban /> Cancel Ride
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-testid={`ride-delete-${ride.id}`} variant="destructive" onClick={() => setConfirm("delete")}>
            <Trash2 /> Delete Ride
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogTitle>{confirm === "delete" ? "Delete this ride?" : "Cancel this ride?"}</DialogTitle>
          <DialogDescription>
            {confirm === "delete"
              ? "It will disappear from the app, and any open requests on it will be cancelled."
              : "Other travellers will no longer see it, and any open requests on it will be cancelled."}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Keep ride</Button>
            <Button data-testid={`ride-confirm-${ride.id}`} variant="destructive" disabled={run.isPending} onClick={() => confirm && run.mutate(confirm)}>
              {confirm === "delete" ? "Delete Ride" : "Cancel Ride"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
