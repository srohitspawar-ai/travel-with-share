// Phone push through Emergent's relay: the backend registers the device under the signed-in
// user. Push does not work in Expo Go or on web — only in installed builds.
import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { apiPost } from "./api";

export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
export const pushSupported = Platform.OS !== "web" && !isExpoGo;

export async function registerForPush(): Promise<void> {
  if (!pushSupported) return;
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return; // never block the app on a denial
    const token = await Notifications.getDevicePushTokenAsync();
    await apiPost("/register-push", { platform: Platform.OS, device_token: String(token.data) });
  } catch {
    // push is best-effort (e.g. not set up until the app is published)
  }
}
