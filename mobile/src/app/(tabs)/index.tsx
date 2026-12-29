import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { IconBox, LinkRow, Rows, Tile, type IconName } from "@/components/bits";
import { Screen, T } from "@/components/ui";
import { C, tint } from "@/lib/theme";
import { useNow } from "@/lib/useNow";

const TASKS: { to: string; id: string; title: string; text: string; icon: IconName; color: string; dark?: boolean }[] = [
  { to: "/find", id: "find", title: "Find a ride", text: "I want to travel", icon: "magnify", color: C.sky },
  { to: "/broadcast", id: "publish", title: "Publish a ride", text: "I have a seat to share", icon: "car", color: C.emerald },
  { to: "/goods", id: "send", title: "Send a parcel", text: "By truck or tempo", icon: "package-variant-closed", color: C.amber, dark: true },
  { to: "/goods?tab=carry", id: "carry", title: "I carry goods", text: "Truck, tempo, pickup", icon: "truck", color: C.amber, dark: true },
];

/** The first page: everything the app does, one tap away. */
export default function Home() {
  const router = useRouter();
  const go = (to: string) => router.push(to as Href);
  const now = useNow();
  return (
    <Screen testID="home-screen" onRefresh={now.refetch}>
      <T v="h1">What do you want to do?</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{TASKS.map(({ to, id, ...t }) => <Tile key={id} testID={`home-${id}`} onPress={() => go(to)} {...t} />)}</View>
      <Pressable testID="home-help" accessibilityRole="button" onPress={() => go("/help")} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 18, borderWidth: 2, borderColor: C.rose, backgroundColor: tint(C.rose, 0.1), padding: 14, opacity: pressed ? 0.8 : 1 })}>
        <IconBox icon="lifebuoy" color="#E11D48" />
        <View style={{ flex: 1 }}><T v="h2">Help on the road</T><T v="small" color="#E2E8F0">Breakdown, accident, petrol, hotel</T></View>
        <Feather name="chevron-right" size={24} color="#CBD5E1" />
      </Pressable>
      <Rows><LinkRow first testID="home-now" icon="clock" title="Going on now" color={now.waiting ? C.amberText : undefined} text={now.waiting ? `${now.waiting} waiting for your answer` : now.items.length ? `${now.items.length} active` : "Requests, active rides and parcels"} onPress={() => go("/now")} /></Rows>
    </Screen>
  );
}
