import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Btn, Field, T } from "@/components/ui";
import { apiPost } from "@/lib/api";
import { useDisplayName } from "@/lib/auth";
import { errorMessage, formatDeparture, formatMoney } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Connection, InterestCreate, Place, RideSearchResult } from "@/lib/types";

export const JOIN_EN = "Can I Join You?";
export const JOIN_MR = "तुमच्यासोबत येऊ का?";

/** "Can I Join You?" — join request from search. No booking or vehicle needed. */
export default function JoinRideButton({ result, from, to, seats, testID }: { result: RideSearchResult; from: Place | null; to: Place | null; seats: number; testID: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const name = useDisplayName();
  const ride = result.ride;
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(`Hi ${ride.owner_name}, can I join you${from ? ` from ${from.label.split(",")[0]}` : ""}?`);
  const send = useMutation({
    mutationFn: (body: InterestCreate) => apiPost<Connection>("/connections/interest", body),
    onSuccess: (c) => {
      toast.success(`Request sent to ${ride.owner_name} — you'll be alerted when they reply`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["ride-search"] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      router.push(`/requests/${c.id}` as Href);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send your request")),
  });

  return (
    <>
      <View style={{ gap: 0 }}>
        <Btn testID={testID} label={`${JOIN_EN}  ·  ${JOIN_MR}`} icon="user-plus" variant="success" big onPress={() => setOpen(true)} />
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" }}>
          <View testID={`${testID}-sheet`} style={{ backgroundColor: C.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12, borderColor: C.border, borderWidth: 1 }}>
            <T v="h2">{JOIN_EN}</T>
            <T v="h3" color={C.emeraldText}>{JOIN_MR}</T>
            <T v="small">
              Ask {ride.owner_name} to share the ride on {formatDeparture(ride.departure_at)}. They can accept or decline; once they accept, the ride is confirmed and you can chat. Phone numbers are shared only if you both agree.
            </T>
            <View style={{ backgroundColor: C.input, borderRadius: 12, padding: 12, gap: 4 }}>
              <T v="small" color={C.text}>{`Get on: ${(from ?? ride.pickup).label}`}</T>
              <T v="small" color={C.text}>{`Get off: ${(to ?? ride.destination).label}`}</T>
              <T v="small" color={C.text}>
                {`Seats: ${seats}${result.share_cost_per_seat != null ? ` · expected share ${formatMoney(result.share_cost_per_seat * seats, ride.currency)}` : ""}`}
              </T>
            </View>
            <Field testID={`${testID}-message`} value={message} onChangeText={setMessage} maxLength={300} multiline />
            <Btn testID={`${testID}-send`} label="Send request" variant="success" big loading={send.isPending} onPress={() => send.mutate({ to_ride_id: ride.id, owner_name: name, message: message.trim() || null, pickup: from, destination: to, seats })} />
            <Btn testID={`${testID}-cancel`} label="Not now" variant="outline" onPress={() => setOpen(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
