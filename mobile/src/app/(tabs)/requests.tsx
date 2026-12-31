import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { NewMark } from "@/components/Chat";
import { RouteLines } from "@/components/RideCard";
import { Btn, Card, Empty, Loading, Pill, Row, Screen, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useConnectionAction } from "@/lib/connectionAction";
import { CONN_TONE, CONNECTION_STATUS_LABELS, formatDeparture } from "@/lib/format";
import { clock, howLong, rideState } from "@/lib/rideTime";
import { C } from "@/lib/theme";
import type { LiveConnection, NotificationList } from "@/lib/types";
import { LIVE, useTick } from "@/lib/useNow";

/** What is happening now, in plain words. */
function nowText(c: LiveConnection, departure: string, at: number) {
  const s = c.status === "confirmed" ? rideState(c, at) : null;
  if (s) return s.phase === "going" ? `${s.text}, reaches ${clock(s.arrives)}` : s.text;
  const gap = new Date(departure).getTime() - at;
  return Math.abs(gap) < 60_000 ? "Leaving now" : gap > 0 ? `Leaves in ${howLong(gap)}` : `Leaving time was ${howLong(-gap)} ago`;
}

function ConnectionCard({ c, me, at, message }: { c: LiveConnection; me: string; at: number; /** Newest message, not read yet. */ message?: string }) {
  const router = useRouter();
  const act = useConnectionAction();
  const incoming = c.host_id === me;
  const other = incoming ? c.requester_name : c.host_name;
  const theirs = incoming ? c.from_ride : c.to_ride;
  const open = () => router.push(`/requests/${c.id}` as Href);
  return (
    <Card testID={`connection-card-${c.id}`}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}><T v="h3" style={{ flex: 1 }}>{c.status === "confirmed" ? `Your ride with ${other}` : incoming ? `${other} wants to join your ride` : `You asked ${other}`}</T><Pill testID={`connection-status-${c.id}`} label={CONNECTION_STATUS_LABELS[c.status]} tone={CONN_TONE[c.status]} /></Row>
      <RouteLines pickup={theirs.pickup_label} destination={theirs.destination_label} />
      <T v="small">{formatDeparture(theirs.departure_at)}</T>
      <T v="small" color={C.skyText}>{nowText(c, theirs.departure_at, at)}</T>
      {message ? <Row testID={`connection-message-${c.id}`} style={{ backgroundColor: C.input, borderRadius: 12, padding: 12 }}><NewMark /><T lines={1} style={{ flex: 1 }}>{message}</T></Row> : null}
      {c.message && c.status === "pending" ? <View style={{ backgroundColor: C.input, borderRadius: 10, padding: 10 }}><T v="small" color={C.text}>{`“${c.message}”`}</T></View> : null}
      {incoming && c.status === "pending" ? (
        <Row><Btn testID={`connection-accept-${c.id}`} label="Accept" icon="check" variant="success" loading={act.isPending} onPress={() => act.mutate({ id: c.id, action: "accept" })} style={{ flex: 1 }} /><Btn testID={`connection-decline-${c.id}`} label="Decline" icon="x" variant="outline" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "decline" })} style={{ flex: 1 }} /></Row>
      ) : null}
      {c.status === "pending" ? <Btn testID={`connection-open-${c.id}`} variant="outline" label="Open" onPress={open} /> : (
        <Row>
          <Btn testID={`connection-chat-${c.id}`} big icon="message-circle" label="Chat" onPress={() => router.push(`/requests/${c.id}?chat=1` as Href)} style={{ flex: 1 }} />
          <Btn testID={`connection-open-${c.id}`} big variant="outline" label="Ride details" onPress={open} style={{ flex: 1 }} />
        </Row>
      )}
      {!incoming && c.status === "pending" ? <Btn testID={`connection-cancel-${c.id}`} label="Withdraw request" variant="ghost" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "cancel" })} /> : null}
    </Card>
  );
}

export default function Requests() {
  const me = useMe();
  const q = useQuery(LIVE);
  const at = useTick();
  const alerts = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<NotificationList>("/notifications"), refetchInterval: 15_000 });
  const newest = (id: string) => alerts.data?.items.find((n) => n.kind === "message" && !n.read && n.link.split("?")[0] === `/requests/${id}`)?.body;
  // People waiting for my answer first, then my confirmed rides, then what I wait for.
  const turn = (c: LiveConnection) => (c.status === "confirmed" ? 1 : c.host_id === me ? 0 : 2);
  const shown = [...(q.data ?? [])].sort((a, b) => turn(a) - turn(b));
  return (
    <Screen testID="requests-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching && !q.isFetchedAfterMount}>
      <View><T v="h1">Requests and chat</T><T v="small">Rides going on now. Finished ones are in My rides, Past.</T></View>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <T v="small" color={C.roseText}>Could not load requests right now.</T> : null}
      {q.data && !shown.length ? <Empty testID="requests-empty" title="No requests now" body="When someone asks to join your ride, or you ask to join theirs, it shows here." cta={{ label: "Find a ride", href: "/find" }} /> : null}
      {shown.map((c) => <ConnectionCard key={c.id} c={c} me={me} at={at} message={newest(c.id)} />)}
    </Screen>
  );
}
