import { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiDelete, apiPatch } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { errorMessage } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Ride } from "@/lib/types";
import { Btn, styles, T } from "./ui";

type Action = "cancel" | "delete";

/** Owner-only ⋮ menu. The API checks ownership again. */
export default function RideMenu({ ride }: { ride: Ride }) {
  const me = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const close = () => {
    setOpen(false);
    setConfirm(null);
  };
  const run = useMutation({
    mutationFn: async (action: Action) => {
      if (action === "delete") await apiDelete(`/rides/${ride.id}`);
      else await apiPatch<Ride>(`/rides/${ride.id}`, { status: "cancelled" });
    },
    onSuccess: (_, action) => {
      toast.success(action === "delete" ? "Ride deleted" : "Ride cancelled");
      close();
      for (const key of ["rides", "ride", "connections", "matches", "ride-search"]) void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!me || me !== ride.owner_id) return null;
  const live = ride.status === "active" || ride.status === "full";

  return (
    <>
      <Pressable testID={`ride-menu-${ride.id}`} accessibilityRole="button" accessibilityLabel="Ride options" hitSlop={10} onPress={() => setOpen(true)} style={{ padding: 4 }}>
        <Feather name="more-vertical" size={18} color={C.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable onPress={close} style={{ flex: 1, justifyContent: "center", padding: 32, backgroundColor: "rgba(0,0,0,0.6)" }}>
          <Pressable onPress={() => {}} style={styles.card}>
            {confirm ? (
              <View style={{ gap: 12 }}>
                <T v="h3">{confirm === "delete" ? "Delete this ride?" : "Cancel this ride?"}</T>
                <T v="small">Any open requests on it will be cancelled.</T>
                <Btn testID={`ride-confirm-${ride.id}`} variant="danger" label={confirm === "delete" ? "Delete Ride" : "Cancel Ride"} loading={run.isPending} onPress={() => run.mutate(confirm)} />
                <Btn label="Keep ride" variant="outline" onPress={close} />
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {live ? <Btn testID={`ride-cancel-${ride.id}`} label="Cancel Ride" icon="slash" variant="outline" onPress={() => setConfirm("cancel")} /> : null}
                <Btn testID={`ride-delete-${ride.id}`} label="Delete Ride" icon="trash-2" variant="ghost" onPress={() => setConfirm("delete")} />
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
