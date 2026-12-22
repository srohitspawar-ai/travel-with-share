import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { Btn, Notice, Row, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import OwnGoogleButton, { ownGoogleConfigured } from "@/components/OwnGoogleButton";
import { APP_NAME } from "@/lib/format";
import { C, tint } from "@/lib/theme";

const FEATURES: [keyof typeof Feather.glyphMap, string, string][] = [
  ["radio", "Broadcast your ride", "Booking a cab, already booked, joining, or driving — post where you're going."],
  ["git-merge", "Smart route matching", "Destination & pickup radius 100 m – 20 km, real route overlap and detour limits."],
  ["shield", "Mutual acceptance", "Nobody joins until both travellers accept and agree on the fare."],
];

export default function Login() {
  const { signIn, signingIn, error } = useAuth();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }}>
      <View style={{ flex: 1, padding: 24, justifyContent: "space-between" }} testID="login-screen">
        <View style={{ gap: 18, marginTop: 24 }}>
          <Row>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.sky, alignItems: "center", justifyContent: "center" }}>
              <Feather name="navigation" size={20} color="#fff" />
            </View>
            <T v="h2">{APP_NAME}</T>
          </Row>
          <T v="h1" style={{ fontSize: 34, lineHeight: 40 }}>{"Going the same way?\n"}<T v="h1" color={C.skyText} style={{ fontSize: 34, lineHeight: 40 }}>Share the ride, split the fare.</T></T>
          <T v="body" color={C.muted}>Match with travellers heading to the same destination — from airports, stations, bus stops, homes or offices.</T>
          <View style={{ gap: 10 }}>
            {FEATURES.map(([icon, title, body]) => (
              <Row key={title} style={{ alignItems: "flex-start", padding: 12, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border }}>
                <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: tint(C.sky, 0.15), alignItems: "center", justifyContent: "center" }}>
                  <Feather name={icon} size={16} color={C.skyText} />
                </View>
                <View style={{ flex: 1 }}>
                  <T v="h3">{title}</T>
                  <T v="tiny">{body}</T>
                </View>
              </Row>
            ))}
          </View>
        </View>
        <View style={{ gap: 10 }}>
          {error ? <Notice color={C.rose} testID="login-error">{error}</Notice> : null}
          {ownGoogleConfigured ? <OwnGoogleButton /> : <Btn testID="login-google-button" label="Continue with Google" icon="log-in" big loading={signingIn} onPress={() => void signIn()} />}
          <T v="tiny" style={{ textAlign: "center" }}>Same account as the website when you use the same email.</T>
        </View>
      </View>
    </SafeAreaView>
  );
}
