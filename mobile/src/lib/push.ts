// Phone push. Default: Expo push service — the app registers its ExponentPushToken with OUR backend,
// which sends through https://exp.host (free; Android delivery needs FCM credentials in your Expo
// project). The native device token is also sent for the optional Emergent relay.
// Push does not work in Expo Go or on web — only in installed builds.
import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { apiPost } from "./api";

export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const pushSupported = Platform.OS !== "web" && !isExpoGo;

let registered: string | null = null;

/** Before signing out: this phone must not get that person's alerts any more. */
export async function forgetPush(): Promise<void> {
  if (!registered) return;
  await apiPost("/unregister-push", { platform: Platform.OS, expo_token: registered }).catch(() => undefined);
  registered = null;
}

export async function registerForPush(): Promise<void> {
  if (!pushSupported) return;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return; // never block the app on a denial
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const expo = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined).catch(() => null);
    const device = await Notifications.getDevicePushTokenAsync().catch(() => null);
    if (!expo && !device) return;
    await apiPost("/register-push", { platform: Platform.OS, expo_token: expo?.data ?? null, device_token: device ? String(device.data) : null });
    registered = expo?.data ?? null;
  } catch {
    // push is best-effort (e.g. FCM credentials not set up yet)
  }
}
