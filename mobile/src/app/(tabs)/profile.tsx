import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { ask, LinkRow, openUrl, Reviews, Rows, Segments } from "@/components/bits";
import ProfileCard from "@/components/ProfileCard";
import { Btn, Card, Row, Screen, T } from "@/components/ui";
import { apiDelete, apiGet, apiPost, SITE } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/format";
import { C, setScreenColour, useScreenColour } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { AccountDeleted, Blocked, ReviewList } from "@/lib/types";

export default function Profile() {
  const router = useRouter();
  const colour = useScreenColour();
  const qc = useQueryClient();
  const { user, signOut } = useAuth();
  const reviews = useQuery({ queryKey: ["reviews", "/me/reviews"], queryFn: () => apiGet<ReviewList>("/me/reviews") });
  const blocks = useQuery({ queryKey: ["blocks"], queryFn: () => apiGet<Blocked[]>("/me/blocks") });
  const unblock = useMutation({ mutationFn: (id: string) => apiDelete(`/me/blocks/${id}`), onSuccess: () => qc.invalidateQueries(), onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: () => apiPost<AccountDeleted>("/me/delete-account"), onSuccess: () => { toast.success("Your account was deleted"); void signOut(); }, onError: (e) => toast.error(errorMessage(e, "Could not delete your account")) });
  return (
    <Screen testID="profile-screen">
      <Card testID="account-card">
        <Row style={{ gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}><Feather name="user" size={22} color={C.skyText} /></View>
          <View style={{ flex: 1 }}><T v="h2" testID="account-name">{user?.name || "Traveller"}</T><T v="small" lines={1}>{user?.email ?? ""}</T></View>
        </Row>
        {reviews.data?.average != null ? <Row><T v="small">Your rating:</T><Reviews path="/me/reviews" average={reviews.data.average} count={reviews.data.count} name="you" /></Row> : null}
      </Card>
      <Card><T v="h3">Screen colour</T><Segments id="screen-colour" options={[["dark", "Dark"], ["bright", "Bright"]] as const} value={colour} onChange={setScreenColour} /></Card>
      <Rows><LinkRow first testID="profile-contact" icon="life-buoy" title="Contact support" text="Tell us your problem" onPress={() => router.push("/contact-support" as Href)} /></Rows>
      <ProfileCard />
      {blocks.data?.length ? <Card testID="blocked-list"><T v="h3">Blocked people</T>{blocks.data.map((b) => <Row key={b.id} style={{ justifyContent: "space-between" }}><T>{b.name}</T><Btn label="Unblock" variant="outline" disabled={unblock.isPending} onPress={() => unblock.mutate(b.id)} /></Row>)}</Card> : null}
      <Rows><LinkRow first icon="file-text" title="Privacy policy" onPress={() => openUrl(`${SITE}/privacy`)} /><LinkRow testID="sign-out-button" icon="log-out" title="Sign out" onPress={() => void signOut()} /></Rows>
      <Btn testID="delete-account-button" label="Delete my account" variant="ghost" loading={del.isPending} onPress={() => ask("Delete your account?", "This cancels your open rides and requests, removes your name from past rides and messages, and deletes your login. This cannot be undone.", "Delete", () => del.mutate())} />
    </Screen>
  );
}
