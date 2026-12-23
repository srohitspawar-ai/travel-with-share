import { apiGet, apiPost } from "@/lib/api";

export const alertsSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Registers this browser for alerts. Call only after permission is granted. */
export async function registerAlerts(): Promise<void> {
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await apiGet<{ key: string }>("/push/web-key");
    const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  }
  await apiPost("/push/web-subscribe", { endpoint: sub.endpoint });
}
