import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Linking from "expo-linking";
import * as SystemUI from "expo-system-ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans";
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import TruckTracker from "@/components/goods/TruckTracker";
import { Btn, T } from "@/components/ui";
import { AuthProvider, useAuth } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import { isExpoGo, registerForPush } from "@/lib/push";
import { C, F, loadScreenColour, useScreenColour } from "@/lib/theme";
import { Toaster } from "@/lib/toast";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Foreground display + Android channel at module scope (installed builds only).
if (Platform.OS !== "web" && !isExpoGo) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}
if (Platform.OS === "android" && !isExpoGo) {
  void Notifications.setNotificationChannelAsync("default", { name: "Default", importance: Notifications.AndroidImportance.MAX, sound: "default" });
}

function PushRouting() {
  const router = useRouter();
  const { user } = useAuth();
  useEffect(() => {
    if (user) void registerForPush(); // after sign-in and on every app open (tokens rotate)
  }, [user]);
  useEffect(() => {
    if (Platform.OS === "web" || isExpoGo) return;
    const open = (data: Record<string, unknown>) => {
      const url = (data.deeplink || data.action_url) as string | undefined;
      if (url) (url.startsWith("http") ? Linking.openURL(url) : router.push(url as Href));
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data || {}));
    void Notifications.getLastNotificationResponseAsync().then((r) => r && open(r.notification.request.content.data || {}));
    return () => sub.remove();
  }, [router]);
  return null;
}

const PAGES: [string, string][] = [
  ["requests/[id]", "Shared ride"], ["ride/[id]", "Ride"], ["notifications", "Alerts"], ["find", "Find a ride"], ["broadcast", "Publish a ride"], ["matches", "Matches"],
  ["now", "Going on now"], ["goods/index", "Send goods"], ["goods/parcels/[id]", "Parcel"], ["help/index", "Help on the road"], ["help/[kind]", "Help on the road"], ["contact-support", "Contact support"],
];

/** While the login is being checked, or when there is no internet at the very start. */
function Starting() {
  const { offline, retry } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 5_000); return () => clearTimeout(t); }, []);
  return (
    <View testID="auth-loading" style={{ flex: 1, backgroundColor: C.page, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 }}>
      {offline ? <><T v="h2" style={{ textAlign: "center" }}>Could not connect</T><T v="small" style={{ textAlign: "center" }}>Check your internet and try again.</T><Btn testID="start-again" big label="Try again" onPress={retry} style={{ alignSelf: "stretch" }} /></> : <><ActivityIndicator size="large" color={C.sky} />{slow ? <T v="small" style={{ textAlign: "center" }}>Starting. The first time can take a minute.</T> : null}</>}
      {offline || slow ? <Btn icon="phone" variant="outline" label="Emergency: call 112" onPress={() => void Linking.openURL("tel:112").catch(() => undefined)} /> : null}
    </View>
  );
}

function Screens({ signedIn }: { signedIn: boolean }) {
  return (
      <View style={{ flex: 1, backgroundColor: C.page }}>
        <Stack screenOptions={{ headerStyle: { backgroundColor: C.page }, headerTintColor: C.text, headerTitleStyle: { fontFamily: F.heading }, contentStyle: { backgroundColor: C.page }, headerShadowVisible: false, headerBackButtonDisplayMode: "minimal" }}>
          {/* One gate owns all auth navigation: signed out -> login, signed in -> app. */}
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            {PAGES.map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="login" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Screen name="sso-callback" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" options={{ title: "Website page" }} />
        </Stack>
      </View>
  );
}

function RootStack() {
  const { user } = useAuth();
  const colour = useScreenColour();
  if (user === undefined) return <Starting />;
  return (
    <View style={{ flex: 1 }}>
      <PushRouting />
      {/* A new key draws the screens again in the chosen colours. The two others stay: they must not start over. */}
      <Screens key={colour} signedIn={!!user} />
      {user ? <TruckTracker /> : null}
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, JetBrainsMono_500Medium });
  const colour = useScreenColour();
  const [colourLoaded, setColourLoaded] = useState(false);
  useEffect(() => { void loadScreenColour().finally(() => setColourLoaded(true)); }, []);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(C.page); }, [colour]);
  const ready = fontsLoaded && colourLoaded;
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.page }} />;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style={colour === "bright" ? "dark" : "light"} />
          <RootStack />
          <Toaster key={colour} />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
