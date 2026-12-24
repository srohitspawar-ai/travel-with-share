import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Btn, Card, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDeparture } from "@/lib/format";
import { C } from "@/lib/theme";
import type { Connection, Participation } from "@/lib/types";

const SHARED = ["accepted", "confirmed"];

function partnerRole(partner: Participation, me: Participation) {
  if (partner === "own_car") return "Driver";
  if (me === "own_car" || partner === "join") return "Passenger";
  if (me === "join") return "Cab host";
  return "Co-traveller";
}

/** Rides shared with another traveller, as passenger or driver. */
export default function ConnectedRides() {
  const router = useRouter();
  const me = useMe();
  const q = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all"), refetchInterval: 30_000 });
  const shared = (q.data ?? []).filter((c) => SHARED.includes(c.status) && !c.outcome);

  return (
    <View style={{ gap: 10 }} testID="connected-rides">
      <T v="label">Connected rides</T>
      {q.isError ? <T v="small" color={C.roseText}>Could not load your connected rides.</T> : null}
      {q.data && shared.length === 0 ? <T v="small" testID="connected-rides-empty">No connected rides yet. Once a request is accepted, your ride partner appears here.</T> : null}
      {shared.map((c) => {
        const isHost = c.host_id === me;
        const name = isHost ? c.requester_name : c.host_name;
        const role = partnerRole((isHost ? c.from_ride : c.to_ride).participation, (isHost ? c.to_ride : c.from_ride).participation);
        const ride = c.to_ride;
        const route = `${ride.pickup_label.split(",")[0]} → ${ride.destination_label.split(",")[0]}`;
        return (
          <Card key={c.id} testID={`connected-ride-${c.id}`} style={{ gap: 8 }}>
            <T v="h3">{name}</T>
            <T v="tiny">{`Your ride partner · ${role} · ${c.status === "confirmed" ? "Confirmed" : "Accepted"}`}</T>
            <T v="small">{`${route} · ${formatDeparture(ride.departure_at)}`}</T>
            <Btn testID={`connected-ride-chat-${c.id}`} label={`Chat with ${name.split(" ")[0]}`} icon="message-circle" onPress={() => router.push(`/requests/${c.id}` as Href)} />
          </Card>
        );
      })}
    </View>
  );
}
