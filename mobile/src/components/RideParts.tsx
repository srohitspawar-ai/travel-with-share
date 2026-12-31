import { useState } from "react";
import { Image, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { errorMessage, formatKm } from "@/lib/format";
import { clock, howLong, rideState } from "@/lib/rideTime";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Connection, Partner, Ride, RidePassenger } from "@/lib/types";
import { useTick } from "@/lib/useNow";
import { ask, Reviews, Sheet } from "./bits";
import { Btn, Card, Field, Row, T } from "./ui";

/** Ride owner only: reached early, so finish now and be free to publish the next ride. */
export function FinishRide({ rideId, testID }: { rideId: string; testID: string }) {
  const qc = useQueryClient();
  const finish = useMutation({
    mutationFn: () => apiPatch<Ride>(`/rides/${rideId}`, { status: "completed" }),
    onSuccess: () => { toast.success("Ride finished. You can publish another ride now."); for (const key of ["rides", "connections", "connection"]) void qc.invalidateQueries({ queryKey: [key] }); },
    onError: (e) => toast.error(errorMessage(e, "Could not finish the ride")),
  });
  return <Btn testID={testID} big variant="success" icon="check-circle" label="I have reached, finish ride" loading={finish.isPending} onPress={() => ask("Have you reached?", "This finishes the ride for everyone, and chat closes.", "Finish ride", () => finish.mutate())} />;
}

/** Start time, reaching time and how much is left: updates by itself. */
export function RideTime({ c, finishId }: { c: Connection; finishId?: string }) {
  const s = rideState(c, useTick());
  if (!s) return null;
  const km = (c.vehicle_ride_id === c.from_ride.id ? c.from_ride : c.to_ride).route_km;
  return (
    <Card testID="ride-time">
      <Row><Feather name="clock" size={20} color={C.sky} /><T v="h2" style={{ flex: 1 }}>{s.text}</T></Row>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: C.card, overflow: "hidden" }}><View style={{ height: 10, width: `${Math.round(s.done * 100)}%`, backgroundColor: C.emerald }} /></View>
      <Row style={{ justifyContent: "space-between" }}>
        <View><T v="tiny">Starts</T><T v="h2">{clock(s.leaves)}</T></View>
        <View style={{ alignItems: "center" }}>{km > 0 ? <T v="h3">{formatKm(km)}</T> : null}<T v="tiny">{`about ${howLong(s.arrives - s.leaves)}`}</T></View>
        <View style={{ alignItems: "flex-end" }}><T v="tiny">Reaches about</T><T v="h2">{clock(s.arrives)}</T></View>
      </Row>
      {finishId && s.phase !== "before" ? <FinishRide rideId={finishId} testID="ride-finish" /> : null}
      <T v="tiny">{`Time includes usual traffic. The ride completes by itself at ${clock(s.closes)}.`}</T>
    </Card>
  );
}

/** Who to look for at the pickup: photo, name and vehicle number. None of this is ID-checked. */
export function PartnerCard({ connectionId }: { connectionId: string }) {
  const p = useQuery({ queryKey: ["partner", connectionId], queryFn: () => apiGet<Partner>(`/connections/${connectionId}/partner`) }).data;
  if (!p) return null;
  return (
    <Card testID="partner-card">
      <Row style={{ gap: 12 }}>
        {p.photo_url ? <Image source={{ uri: p.photo_url }} accessibilityLabel={p.name} style={{ width: 56, height: 56, borderRadius: 28 }} /> : <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}><T v="h2">{p.name.charAt(0)}</T></View>}
        <View style={{ flex: 1, gap: 3 }}><T v="h2">{p.name}</T>{p.rating != null ? <Reviews path={`/users/${p.user_id}/reviews`} average={p.rating} count={p.rating_count} name={p.name} /> : null}{p.vehicle_number ? <T v="mono">{p.vehicle_number}</T> : null}</View>
      </Row>
    </Card>
  );
}

export type RidePerson = RidePassenger & { tag?: string };
/** Who is on the ride. First names and areas only, never an address or number. */
export function Passengers({ people, title = "Passengers", testID }: { people: RidePerson[]; title?: string; testID: string }) {
  return (
    <View testID={testID} style={{ gap: 10 }}>
      <T v="h3">{title}</T>
      {!people.length ? <T v="small">No passengers yet. You can be the first.</T> : null}
      {people.map((p, i) => (
        <Row key={i} style={{ gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: p.is_me ? "#0369A1" : C.card }}><T v="h3" color={p.is_me ? "#fff" : C.text}>{p.name.charAt(0).toUpperCase()}</T></View>
          <View style={{ flex: 1 }}><T v="h3">{`${p.is_me ? "You" : p.name}${p.seats > 1 ? ` + ${p.seats - 1} more` : ""}${p.rating != null ? `  ★ ${p.rating.toFixed(1)}` : ""}`}</T>{p.from_place && p.to_place ? <T v="small" lines={1}>{p.from_place === p.to_place ? `In ${p.from_place}` : `${p.from_place} → ${p.to_place}`}</T> : null}</View>
          {p.tag ? <T v="tiny" color={C.soft}>{p.tag}</T> : null}
        </Row>
      ))}
    </View>
  );
}

export function ReportBlock({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const qc = useQueryClient();
  const router = useRouter();
  const send = useMutation({
    mutationFn: (block: boolean) => apiPost(`/connections/${connectionId}/report`, { reason: reason.trim(), block }),
    onSuccess: (_r, block) => {
      setOpen(false);
      setReason("");
      if (!block) return toast.success("Report sent");
      void qc.invalidateQueries();
      toast.success(`${otherName} is blocked`);
      router.replace("/requests" as Href);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not send")),
  });
  return (
    <>
      <Btn testID="report-open" variant="ghost" icon="flag" label={`Report or block ${otherName}`} onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Report or block">
        <Field testID="report-reason" label="What happened?" value={reason} onChangeText={setReason} maxLength={500} multiline />
        <Btn testID="report-send" variant="outline" big label="Send report" disabled={!reason.trim() || send.isPending} onPress={() => send.mutate(false)} />
        <Btn testID="report-block" variant="danger" big label={`Block ${otherName}`} disabled={send.isPending} onPress={() => send.mutate(true)} />
        <T v="tiny">Block cancels any ride between you, and you will no longer see each other.</T>
      </Sheet>
    </>
  );
}

const REASONS = ["This ride looks fake", "Wrong price or details", "Asks for money in advance", "Bad behaviour"];
/** For someone looking at another person's ride. */
export function ReportRide({ rideId }: { rideId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const send = useMutation({ mutationFn: () => apiPost(`/rides/${rideId}/report`, { reason: reason.trim() }), onSuccess: () => { toast.success("Report sent. Thank you."); setOpen(false); setReason(""); }, onError: (e) => toast.error(errorMessage(e, "Could not send the report")) });
  return (
    <>
      <Btn testID={`ride-report-${rideId}`} variant="ghost" icon="alert-triangle" label="Report ride" onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Report ride">
        <T v="small">What is wrong? The ride owner will not know who reported.</T>
        {REASONS.map((r) => <Btn key={r} label={r} variant={reason === r ? "primary" : "outline"} onPress={() => setReason(r)} />)}
        <Field testID="ride-report-reason" placeholder="Something else" value={REASONS.includes(reason) ? "" : reason} onChangeText={setReason} maxLength={500} />
        <Btn testID="ride-report-send" big variant="danger" label="Send report" disabled={reason.trim().length < 3} loading={send.isPending} onPress={() => send.mutate()} />
      </Sheet>
    </>
  );
}
