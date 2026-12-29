import { Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { IconBox } from "@/components/bits";
import { Btn, Notice, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { C } from "@/lib/theme";

export default function Login() {
  const { signIn, signingIn, error } = useAuth();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }}>
      <View style={{ flex: 1, padding: 24, justifyContent: "space-between" }} testID="login-screen">
        <View style={{ gap: 18, marginTop: 48 }}>
          <IconBox icon="map-marker-path" color={C.sky} size={66} />
          <T v="h1" style={{ fontSize: 33, lineHeight: 40 }}>Going the same way? Share the ride.</T>
          <T style={{ fontSize: 17, lineHeight: 25 }} color="#CBD5E1">Find a ride, send a parcel, and get help on the road.</T>
        </View>
        <View style={{ gap: 12 }}>
          {error ? <Notice color={C.rose} testID="login-error">{error}</Notice> : null}
          {Platform.OS === "ios" ? <Btn testID="login-apple-button" variant="light" label="Sign in with Apple" big disabled={signingIn} onPress={() => void signIn("apple")} /> : null}
          <Btn testID="login-google-button" variant={Platform.OS === "ios" ? "outline" : "light"} label="Continue with Google" big loading={signingIn} onPress={() => void signIn("google")} />
          <T v="small" style={{ textAlign: "center" }}>Use the same email as on the website to see your rides here.</T>
        </View>
      </View>
    </SafeAreaView>
  );
}
