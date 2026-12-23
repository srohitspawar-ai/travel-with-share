import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import { useDisplayName } from "@/lib/auth";
import { errorMessage, badgeLabel, shortPlace } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Connection, InterestCreate, Participation, Ride } from "@/lib/types";
import { Btn, Field, styles, T } from "./ui";

const VEHICLES: Participation[] = ["booked", "own_car"];

/** Mirrors backend lib/matching.pair_allowed. */
export function pairAllowed(a: Participation, b: Participation): boolean {
  if (a === "join") return b !== "join";
  if (VEHICLES.includes(a)) return b === "will_book" || b === "join";
  return true;
}

function Option({ title, sub, active, onPress, testID }: { title: string; sub: string; active: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={[styles.option, { borderColor: active ? C.sky : C.line, backgroundColor: active ? tint(C.sky, 0.1) : "transparent" }]}>
      <T v="h3">{title}</T>
      <T v="tiny">{sub}</T>
    </Pressable>
  );
}

export default function InterestButton({ ride, fromRideId, testID }: { ride: Ride; fromRideId?: string; testID: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const name = useDisplayName();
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
      router.push(`/requests/${c.id}` as Href);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send your interest")),
  });

  return (
    <>
      <Btn testID={testID} label="I'm Interested – Let's Go Together" icon="zap" variant="indigo" onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" }}>
          <View testID="interest-sheet" style={{ backgroundColor: C.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12, borderColor: C.border, borderWidth: 1 }}>
            <T v="h2">Travel together with {ride.owner_name}?</T>
            <T v="small">
              {ride.owner_name} · {badgeLabel(ride.participation, ride.vehicle_type).toLowerCase()}. If they accept, you can chat, agree a pickup point and the fare before confirming.
            </T>
            {!fromRideId ? (
              <View style={{ gap: 8 }} testID="interest-ride-options">
                <T v="tiny">Send as</T>
                <Option testID="interest-option-auto" active={choice === "auto"} onPress={() => setChoice("auto")} title={autoAs === "join" ? "Join this ride" : "I'll book a cab for us"} sub={`Same route and time as ${ride.owner_name}'s broadcast`} />
                {usable.map((r) => (
                  <Option key={r.id} testID={`interest-option-${r.id}`} active={choice === r.id} onPress={() => setChoice(r.id)} title={`My broadcast: ${shortPlace(r.pickup.label)} → ${shortPlace(r.destination.label)}`} sub={badgeLabel(r.participation, r.vehicle_type)} />
                ))}
              </View>
            ) : null}
            <Field testID="interest-message-input" value={message} onChangeText={setMessage} maxLength={300} multiline placeholder="e.g. Landing 10:40 at T1, one cabin bag" />
            <Btn testID="interest-send-button" label="Send interest" variant="indigo" big loading={send.isPending} onPress={() => send.mutate({ to_ride_id: ride.id, from_ride_id: choice === "auto" ? null : choice, owner_name: name, message: message.trim() || null })} />
            <Btn testID="interest-close-button" label="Not now" variant="outline" onPress={() => setOpen(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
