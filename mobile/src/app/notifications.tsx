import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Btn, Empty, Loading, Row, Screen, T } from "@/components/ui";
import { apiGet, apiPost } from "@/lib/api";
import { C, tint } from "@/lib/theme";
import type { NotificationKind, NotificationList } from "@/lib/types";

const ICONS: Record<NotificationKind, keyof typeof Feather.glyphMap> = {
  match: "git-merge",
  request: "inbox",
  accepted: "check-circle",
  declined: "x-circle",
  fare: "dollar-sign",
  confirmed: "check-circle",
  cancelled: "x-circle",
  message: "message-circle",
  broadcast: "radio",
  contact: "phone",
  completed: "flag",
};

function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export default function Notifications() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<NotificationList>("/notifications"), refetchInterval: 15_000 });
  const markOne = useMutation({ mutationFn: (id: string) => apiPost<NotificationList>(`/notifications/${id}/read`), onSuccess: (d) => qc.setQueryData(["notifications"], d) });
  const markAll = useMutation({ mutationFn: () => apiPost<NotificationList>("/notifications/read-all"), onSuccess: (d) => qc.setQueryData(["notifications"], d) });
  const unread = q.data?.unread ?? 0;

  return (
    <Screen testID="notifications-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {unread > 0 ? <Btn testID="notifications-mark-all-read" label="Mark all read" icon="check" variant="outline" onPress={() => markAll.mutate()} /> : null}
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <T v="small">Alerts are unavailable right now.</T> : null}
      {q.data?.items.length === 0 ? <Empty testID="notifications-empty" title="No new alerts" body="New matches, requests and messages will appear here." /> : null}
      <View testID="notifications-list" style={{ gap: 8 }}>
        {q.data?.items.map((n) => (
          <Pressable
            key={n.id}
            testID={`notification-item-${n.id}`}
            onPress={() => {
              if (!n.read) markOne.mutate(n.id);
              router.push((n.link || "/") as Href);
            }}
            style={({ pressed }) => ({ borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 12, backgroundColor: n.read ? C.panel : tint(C.sky, 0.08), opacity: pressed ? 0.8 : 1 })}
          >
            <Row style={{ alignItems: "flex-start" }}>
              <Feather name={ICONS[n.kind] ?? "bell"} size={16} color={n.read ? C.dim : C.sky} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <T v="h3" color={n.read ? C.muted : C.text}>{n.title}</T>
                <T v="tiny" lines={2}>{n.body}</T>
                <T v="tiny" color={C.dim}>{timeAgo(n.created_at)}</T>
              </View>
              {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.sky, marginTop: 6 }} /> : null}
            </Row>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
