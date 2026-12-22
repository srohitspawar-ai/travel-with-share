import { Pressable, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { C, F } from "@/lib/theme";
import type { NotificationList } from "@/lib/types";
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
  ["index", "Find a ride", "search"],
  ["broadcast", "Publish", "radio"],
  ["requests", "Requests", "inbox"],
  ["explore", "Explore", "compass"],
  ["more", "My rides", "user"],
];

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.page },
        headerShadowVisible: false,
        headerTintColor: C.text,
        headerTitle: "TRAVEL WITH SHARE",
        headerTitleStyle: { fontFamily: F.display, fontSize: 16, letterSpacing: 0.3 },
        headerRight: () => <Bell />,
        sceneStyle: { backgroundColor: C.page },
        tabBarStyle: { backgroundColor: "#0B1120", borderTopColor: C.border, height: 64, paddingTop: 6, paddingBottom: 8 },
        tabBarActiveTintColor: C.sky,
        tabBarInactiveTintColor: C.dim,
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 },
      }}
    >
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarButtonTestID: `tab-${name}`, tabBarIcon: ({ color }) => <Feather name={icon} size={20} color={color as string} /> }} />
      ))}
      {/* Matches stays reachable (/matches from Explore and My rides) without its own tab. */}
      <Tabs.Screen name="matches" options={{ href: null, title: "Matches" }} />
    </Tabs>
  );
}
