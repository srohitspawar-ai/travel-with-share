import { Alert, Linking, Platform, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import ProfileCard from "@/components/ProfileCard";
import RideCard from "@/components/RideCard";
import ShareRideButton from "@/components/ShareRideButton";
import { Btn, Card, Empty, Loading, Notice, Row, Screen, T } from "@/components/ui";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/format";
import { pushSupported } from "@/lib/push";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Ride, RideUpdate } from "@/lib/types";

export default function MyRides() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user, signOut } = useAuth();
  const q = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: RideUpdate }) => apiPatch<Ride>(`/rides/${id}`, body),
    onSuccess: (r) => {
      toast.success(r.status === "cancelled" ? "Ride cancelled" : "Ride marked completed");
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const del = useMutation({
    mutationFn: () => apiPost("/me/delete-account"),
    onSuccess: () => {
      toast.success("Your account was deleted");
      void signOut();
    },
    onError: (e) => toast.error(errorMessage(e, "Could not delete your account")),
  });
  const confirmDelete = () => {
    const msg = "This cancels your open rides and requests, removes your name from past rides and messages, and deletes your login. This cannot be undone.";
    if (Platform.OS === "web") {
      if (globalThis.confirm?.(msg)) del.mutate();
      return;
    }
    Alert.alert("Delete your account?", msg, [
      { text: "Keep account", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => del.mutate() },
    ]);
  };
  const site = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";

  return (
    <Screen testID="my-rides-screen" onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <Card testID="account-card">
        <Row>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}>
            <Feather name="user" size={18} color={C.skyText} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="h3" testID="account-name">{user?.name ?? "Traveller"}</T>
            <T v="tiny" testID="account-email">{user?.email ?? ""}</T>
          </View>
          <Btn testID="sign-out-button" label="Sign out" variant="outline" onPress={() => void signOut()} />
        </Row>
        {!pushSupported ? <Notice color={C.sky} testID="push-note">Phone notifications arrive in the installed app. In Expo Go, check the bell for alerts.</Notice> : null}
      </Card>
      <ProfileCard />
      <Row>
        <Btn testID="open-calculator-button" label="Fare split calculator" icon="percent" variant="outline" onPress={() => router.push("/calculator")} style={{ flex: 1 }} />
        <Btn testID="open-alerts-button" label="Alerts" icon="bell" variant="outline" onPress={() => router.push("/notifications")} />
      </Row>
      <View>
        <T v="h1">My rides</T>
        <T v="small">Everything you've broadcast.</T>
      </View>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <T v="small" color={C.roseText}>Could not load your rides.</T> : null}
      {q.data && q.data.length === 0 ? <Empty testID="my-rides-empty" title="No rides yet" body="Broadcast your first ride to start matching." cta={{ label: "Broadcast a ride", href: "/broadcast" }} /> : null}
      {q.data?.map((r) => (
        <RideCard
          key={r.id}
          ride={r}
          testID={`my-ride-${r.id}`}
          action={
            r.status === "active" || r.status === "full" ? (
              <View style={{ gap: 8 }}>
                {r.status === "active" ? <ShareRideButton id={r.id} participation={r.participation} from={r.pickup.label} to={r.destination.label} testID={`my-ride-share-${r.id}`} /> : null}
                <Row>
                  <Btn testID={`my-ride-matches-${r.id}`} label="Matches" variant="success" onPress={() => router.push(`/matches?ride=${r.id}` as Href)} style={{ flex: 1 }} />
                  <Btn testID={`my-ride-complete-${r.id}`} label="Completed" variant="outline" disabled={update.isPending} onPress={() => update.mutate({ id: r.id, body: { status: "completed" } })} />
                  <Btn testID={`my-ride-cancel-${r.id}`} label="Cancel" variant="ghost" disabled={update.isPending} onPress={() => update.mutate({ id: r.id, body: { status: "cancelled" } })} />
                </Row>
              </View>
            ) : undefined
          }
        />
      ))}
      <Card testID="account-danger-card">
        <T v="h3">Privacy & account</T>
        <Row>
          <Btn testID="privacy-policy-button" label="Privacy policy" icon="file-text" variant="outline" onPress={() => void Linking.openURL(`${site}/privacy`)} style={{ flex: 1 }} />
          <Btn testID="delete-account-button" label="Delete account" icon="trash-2" variant="ghost" loading={del.isPending} onPress={confirmDelete} />
        </Row>
      </Card>
    </Screen>
  );
}
