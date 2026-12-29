import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { Empty, Loading, Screen, T } from "@/components/ui";
import { C, tint } from "@/lib/theme";
import { useNow, type NowItem } from "@/lib/useNow";

/** Requests, rides, parcels and truck trips going on: one tap opens each. */
export default function Now() {
  const router = useRouter();
  const { items, loading, failed, refetch } = useNow();
  const groups: [string, NowItem[]][] = [["Waiting for your answer", items.filter((i) => i.answer)], ["Active", items.filter((i) => !i.answer)]];
  return (
    <Screen testID="now-screen" onRefresh={refetch}>
      {failed ? <T v="small" color={C.roseText}>Could not load everything. Check your internet.</T> : null}
      {loading && !items.length ? <Loading /> : null}
      {!loading && !failed && !items.length ? <Empty testID="now-empty" title="Nothing going on now" body="Your active rides, parcels and requests show here." cta={{ label: "Find a ride", href: "/find" }} /> : null}
      {groups.map(([title, list]) => list.length ? (
        <View key={title} style={{ gap: 8 }}>
          <T v="h2">{title}</T>
          {list.map((i) => (
            <Pressable key={i.id} testID={`now-${i.id}`} accessibilityRole="button" onPress={() => router.push(i.to as Href)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, borderRadius: 18, borderWidth: 1, padding: 14, borderColor: i.answer ? C.amber : C.border, backgroundColor: i.answer ? tint(C.amber, 0.1) : C.panel, opacity: pressed ? 0.8 : 1 })}>
              <View style={{ flex: 1 }}><T v="h3">{i.title}</T><T v="small" color={i.answer ? C.amberText : "#CBD5E1"}>{i.text}</T></View>
              <Feather name="chevron-right" size={22} color={C.muted} />
            </Pressable>
          ))}
        </View>
      ) : null)}
    </Screen>
  );
}
