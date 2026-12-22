import { useEffect } from "react";
import { Platform, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Linking from "expo-linking";
import { QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans";
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold } from "@expo-google-fonts/dm-sans";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import { AuthProvider, useAuth } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import { isExpoGo, registerForPush } from "@/lib/push";
import { C, F } from "@/lib/theme";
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

function RootStack() {
  const { user } = useAuth();
  useEffect(() => {
    if (user !== undefined) void SplashScreen.hideAsync();
  }, [user]);
  if (user === undefined) return <View style={{ flex: 1, backgroundColor: C.page }} testID="auth-loading" />;
  const header = { headerStyle: { backgroundColor: C.page }, headerTintColor: C.text, headerTitleStyle: { fontFamily: F.heading }, contentStyle: { backgroundColor: C.page }, headerShadowVisible: false };
  return (
    <>
      <PushRouting />
      <Stack screenOptions={header}>
        {/* One gate owns all auth navigation: signed out -> login, signed in -> app. */}
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="requests/[id]" options={{ title: "Shared journey" }} />
          <Stack.Screen name="ride/[id]" options={{ title: "Ride" }} />
          <Stack.Screen name="notifications" options={{ title: "Alerts" }} />
          <Stack.Screen name="calculator" options={{ title: "Fare split" }} />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, JetBrainsMono_500Medium });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.page }} />;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="light" />
          <RootStack />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
