import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { RouteLines } from "@/components/RideCard";
import { Btn, Card, Chip, Empty, Loading, Pill, Row, Screen, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useConnectionAction } from "@/lib/connectionAction";
import { useMe } from "@/lib/auth";
import { CONN_TONE, CONNECTION_STATUS_LABELS, formatDeparture, formatKm, formatMoney } from "@/lib/format";
import { C } from "@/lib/theme";
import type { Connection } from "@/lib/types";

function ConnectionCard({ c, incoming, me }: { c: Connection; incoming: boolean; me: string }) {
  const router = useRouter();
  const act = useConnectionAction();
  const other = incoming ? c.requester_name : c.host_name;
  const theirRide = incoming ? c.from_ride : c.to_ride;
  const needsMyAgreement = c.status === "accepted" && c.fare_proposal && !c.fare_agreed_by.includes(me);
  return (
    <Card testID={`connection-card-${c.id}`}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <T v="h3" style={{ flex: 1 }}>{incoming ? `${other} wants to share your ride` : `You asked ${other}`}</T>
        <Pill testID={`connection-status-${c.id}`} label={CONNECTION_STATUS_LABELS[c.status]} tone={CONN_TONE[c.status]} />
      </Row>
      <T v="label" style={{ fontSize: 10 }}>{incoming ? `${other}'s route` : `${other}'s ride`}</T>
      <RouteLines pickup={theirRide.pickup_label} destination={theirRide.destination_label} />
      <T v="tiny">{`${formatDeparture(theirRide.departure_at)} · overlap ${Math.round(c.breakdown.route_overlap_pct)}% · detour ${formatKm(c.breakdown.detour_km)} · score ${Math.round(c.breakdown.score)}`}</T>
      {c.message ? <View style={{ backgroundColor: C.input, borderRadius: 10, padding: 10 }}><T v="small" color={C.text}>“{c.message}”</T></View> : null}
      {c.fare_proposal ? <T v="tiny">{`Proposed fare: ${formatMoney(c.fare_proposal.result.total, c.currency)} total by ${c.fare_proposal.proposed_by_name}`}</T> : null}
      <Row>
        {incoming && c.status === "pending" ? (
          <>
            <Btn testID={`connection-accept-${c.id}`} label="Accept" icon="check" variant="success" loading={act.isPending} onPress={() => act.mutate({ id: c.id, action: "accept" })} style={{ flex: 1 }} />
            <Btn testID={`connection-decline-${c.id}`} label="Decline" icon="x" variant="outline" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "decline" })} style={{ flex: 1 }} />
          </>
        ) : null}
        {c.status === "accepted" || c.status === "confirmed" ? (
          <Btn testID={`connection-open-fare-${c.id}`} label={c.status === "confirmed" ? "View confirmed ride" : needsMyAgreement ? "Review proposed fare" : "Agree pickup & fare"} onPress={() => router.push(`/requests/${c.id}` as Href)} style={{ flex: 1 }} />
        ) : null}
        {c.status === "pending" ? <Btn testID={`connection-open-${c.id}`} label="Open" variant="outline" onPress={() => router.push(`/requests/${c.id}` as Href)} /> : null}
        {!incoming && c.status === "pending" ? <Btn testID={`connection-cancel-${c.id}`} label="Withdraw" variant="outline" disabled={act.isPending} onPress={() => act.mutate({ id: c.id, action: "cancel" })} /> : null}
      </Row>
    </Card>
  );
}

export default function Requests() {
  const me = useMe();
  const [tab, setTab] = useState<"incoming" | "outgoing">("incoming");
  const q = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 20_000 });
  const incoming = (q.data ?? []).filter((c) => c.status !== "declined" && c.host_id === me);
  const outgoing = (q.data ?? []).filter((c) => c.status !== "declined" && c.requester_id === me);
  const items = tab === "incoming" ? incoming : outgoing;

  return (
    <Screen testID="requests-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <View>
        <T v="h1">Ride requests</T>
        <T v="small">Both travellers accept and agree on the fare before a ride is confirmed.</T>
      </View>
      <Row>
        <Chip testID="requests-tab-incoming" label={`Incoming (${incoming.length})`} active={tab === "incoming"} onPress={() => setTab("incoming")} />
        <Chip testID="requests-tab-outgoing" label={`Sent (${outgoing.length})`} active={tab === "outgoing"} onPress={() => setTab("outgoing")} />
      </Row>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <T v="small" color={C.roseText}>Could not load requests right now.</T> : null}
      {q.data && items.length === 0 ? (
        <Empty
          testID={tab === "incoming" ? "requests-incoming-empty" : "requests-outgoing-empty"}
          title={tab === "incoming" ? "No incoming requests" : "No requests sent"}
          body={tab === "incoming" ? "When a matching traveller asks to share your ride, it appears here." : "Find a matching traveller and send a ride request."}
          cta={tab === "incoming" ? undefined : { label: "See matches", href: "/matches" }}
        />
      ) : null}
      {items.map((c) => (
        <ConnectionCard key={c.id} c={c} incoming={tab === "incoming"} me={me} />
      ))}
    </Screen>
  );
}
