import { Pressable, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { C, F } from "@/lib/theme";
import type { NotificationList } from "@/lib/types";
import { useMe } from "@/lib/auth";
import { LIVE, rideAsksMe } from "@/lib/useNow";
import { T } from "@/components/ui";

function Bell() {
  const router = useRouter();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<NotificationList>("/notifications"), refetchInterval: 15_000 });
  const unread = q.data?.unread ?? 0;
  return (
    <Pressable testID="notifications-bell" accessibilityLabel={`Alerts${unread ? `, ${unread} unread` : ""}`} onPress={() => router.push("/notifications")} hitSlop={10} style={{ marginRight: 16 }}>
      <Feather name="bell" size={22} color={C.text} />
      {unread > 0 ? (
        <View testID="notifications-unread-count" style={{ position: "absolute", top: -6, right: -8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.rose, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
          <T v="tiny" color="#fff" style={{ fontSize: 10 }}>{unread > 9 ? "9+" : String(unread)}</T>
        </View>
      ) : null}
    </Pressable>
  );
}

const TABS: [string, string, keyof typeof Feather.glyphMap][] = [
  ["index", "Home", "home"],
  ["requests", "Requests", "inbox"],
  ["my-rides", "My rides", "map"],
  ["profile", "Profile", "user"],
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const me = useMe();
  // The same number as on the Requests page: people who wait for my answer.
  const waiting = useQuery(LIVE).data?.filter((c) => rideAsksMe(c, me)).length ?? 0;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.page },
        headerShadowVisible: false,
        headerTintColor: C.text,
        headerTitle: "TRAVEL WITH SHARE",
        headerTitleAlign: "left",
        headerTitleStyle: { fontFamily: F.display, fontSize: 16 },
        headerRight: () => <Bell />,
        sceneStyle: { backgroundColor: C.page },
        tabBarStyle: { backgroundColor: "#0B1120", borderTopColor: C.border, height: 70 + insets.bottom, paddingTop: 6, paddingBottom: 6 + insets.bottom },
        tabBarActiveTintColor: "#38BDF8",
        tabBarInactiveTintColor: C.muted,
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 12 },
      }}
    >
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarButtonTestID: `tab-${name}`, tabBarBadge: name === "requests" && waiting ? waiting : undefined, tabBarBadgeStyle: { backgroundColor: C.rose, color: "#fff" }, tabBarIcon: ({ color }) => <Feather name={icon} size={22} color={color as string} /> }} />
      ))}
    </Tabs>
  );
}
