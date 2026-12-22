import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import InterestButton from "@/components/InterestButton";
import RideCard from "@/components/RideCard";
import { Btn, Card, Chip, Empty, Loading, Row, Screen, styles, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { PARTICIPATION, PARTICIPATIONS } from "@/lib/format";
import { C } from "@/lib/theme";
import type { Connection, Ride } from "@/lib/types";

type Kind = "all" | "organisers" | "joiners";

export default function Explore() {
  const router = useRouter();
  const me = useMe();
  const { user } = useAuth();
  const [kind, setKind] = useState<Kind>("all");
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const open = useQuery({ queryKey: ["rides", "open", kind], queryFn: () => apiGet<Ride[]>(`/rides/open${kind === "all" ? "" : `?kind=${kind}`}`), refetchInterval: 30_000 });
  const conns = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all") });

  const active = (mine.data ?? []).filter((r) => r.status === "active" || r.status === "full");
  const next = active.length ? [...active].sort((a, b) => a.departure_at.localeCompare(b.departure_at))[0] : null;
  const needsMe = (conns.data ?? []).filter((c) => (c.status === "pending" && c.host_id === me) || (c.status === "accepted" && c.fare_proposal && !c.fare_agreed_by.includes(me))).length;
  const refresh = () => void Promise.all([mine.refetch(), open.refetch(), conns.refetch()]);

  return (
    <Screen testID="explore-screen" onRefresh={refresh} refreshing={open.isRefetching}>
      <View>
        <T v="small">Hello{user?.name ? `, ${user.name.split(" ")[0]}` : ""}</T>
        <T v="h1">Where are you heading?</T>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {PARTICIPATIONS.map((p) => (
          <Pressable key={p} testID={`explore-quick-${p}`} onPress={() => router.push(`/broadcast?as=${p}` as Href)} style={({ pressed }) => [styles.option, { flexBasis: "48%", flexGrow: 1, borderColor: C.border, backgroundColor: C.panel, opacity: pressed ? 0.8 : 1 }]}>
            <T v="h3">{PARTICIPATION[p].title}</T>
            <T v="tiny">{PARTICIPATION[p].short}</T>
          </Pressable>
        ))}
      </View>

      <Pressable testID="explore-broadcast-cta" onPress={() => router.push("/broadcast")} style={({ pressed }) => ({ borderRadius: 20, padding: 16, backgroundColor: C.sky, flexDirection: "row", alignItems: "center", justifyContent: "space-between", transform: [{ scale: pressed ? 0.99 : 1 }] })}>
        <View style={{ flex: 1 }}>
          <T v="h2" color="#fff">Broadcast a ride</T>
          <T v="small" color="#E0F2FE">From an airport, station, bus stop, home or office</T>
        </View>
        <Feather name="radio" size={28} color="#fff" />
      </Pressable>

      <Row>
        <Card style={{ flex: 1, gap: 2 }} testID="explore-active-rides-count">
          <T v="tiny">My active rides</T>
          <T v="h1">{mine.isError ? "—" : String(active.length)}</T>
        </Card>
        <Pressable style={{ flex: 1 }} onPress={() => router.push("/requests")} testID="explore-action-needed-count">
          <Card style={{ gap: 2 }}>
            <T v="tiny">Requests need you</T>
            <T v="h1" color={C.amberText}>{conns.isError ? "—" : String(needsMe)}</T>
          </Card>
        </Pressable>
      </Row>

      {next ? (
        <View style={{ gap: 8 }}>
          <T v="label">Your next ride</T>
          <RideCard ride={next} testID="explore-next-ride-card" action={<Btn testID="explore-next-ride-matches-link" label="See matches" icon="arrow-right" variant="success" onPress={() => router.push(`/matches?ride=${next.id}` as Href)} />} />
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <T v="label">Who's going your way?</T>
        <View style={styles.wrapRow}>
          {([["all", "Everyone"], ["organisers", "Booking / booked / driving"], ["joiners", "Looking to join"]] as const).map(([k, l]) => (
            <Chip key={k} testID={`explore-filter-${k}`} label={l} active={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        {open.isLoading ? <Loading /> : null}
        {open.isError ? <T v="small">Could not load broadcasts right now.</T> : null}
        {open.data && open.data.length === 0 ? <Empty testID="explore-open-empty" title="No broadcasts yet" body="Be the first — broadcast your ride and anyone heading the same way can find you." cta={{ label: "Broadcast now", href: "/broadcast" }} /> : null}
        {open.data?.map((r) => (
          <RideCard key={r.id} ride={r} invite testID={`explore-open-ride-${r.id}`} action={<InterestButton ride={r} testID={`explore-interest-${r.id}`} />} />
        ))}
      </View>
    </Screen>
  );
}
