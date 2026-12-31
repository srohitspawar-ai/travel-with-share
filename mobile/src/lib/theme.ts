import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ScreenColour = "dark" | "bright";
const KEY = "screen-colour";

const DARK = {
  page: "#090D14",
  panel: "#111827",
  card: "#1E293B",
  input: "#0F172A",
  bar: "#0B1120",
  border: "#1F2A3C",
  line: "#334155",
  text: "#F8FAFC",
  soft: "#CBD5E1",
  muted: "#94A3B8",
  dim: "#64748B",
  active: "#38BDF8",
  sky: "#0EA5E9",
  skyText: "#7DD3FC",
  emerald: "#10B981",
  emeraldText: "#6EE7B7",
  emeraldBox: "#052E26",
  amber: "#F59E0B",
  amberText: "#FCD34D",
  rose: "#F43F5E",
  roseText: "#FDA4AF",
  roseSoft: "#FECDD3",
  roseBox: "#3B0A18",
  indigo: "#6366F1",
  indigoText: "#C7D2FE",
  fuchsia: "#D946EF",
  fuchsiaText: "#F0ABFC",
  whatsapp: "#25D366",
};

const BRIGHT: typeof DARK = {
  ...DARK,
  page: "#F1F5F9",
  panel: "#FFFFFF",
  card: "#E2E8F0",
  input: "#F8FAFC",
  bar: "#FFFFFF",
  border: "#E2E8F0",
  line: "#CBD5E1",
  text: "#0F172A",
  soft: "#334155",
  muted: "#475569",
  dim: "#5B6779",
  active: "#0369A1",
  sky: "#0284C7",
  emerald: "#059669",
  rose: "#E11D48",
  skyText: "#0369A1",
  emeraldText: "#047857",
  emeraldBox: "#D1FAE5",
  amberText: "#92400E",
  roseText: "#BE123C",
  roseSoft: "#9F1239",
  roseBox: "#FFE4E6",
  indigoText: "#3730A3",
  fuchsiaText: "#A21CAF",
};

let chosen: ScreenColour = "dark";
const listeners = new Set<() => void>();

/** The colours in use now. Read them while drawing; for a list outside a component use `themed`. */
export const C = { ...DARK };

/** A list of colours made outside a component, made again after the person changes the screen colour. */
export function themed<T extends object>(make: () => T): T {
  const made: Partial<Record<ScreenColour, T>> = {};
  return new Proxy({} as T, { get: (_, key) => Reflect.get((made[chosen] ??= make()), key) });
}

function show(next: ScreenColour): void {
  chosen = next;
  Object.assign(C, next === "bright" ? BRIGHT : DARK);
  // The phone's own windows (keyboard, date and time, "Are you sure?") follow too.
  Appearance.setColorScheme?.(next === "bright" ? "light" : "dark");
  listeners.forEach((tell) => tell());
}

export async function loadScreenColour(): Promise<void> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved === "bright") show("bright");
}

export function setScreenColour(next: ScreenColour): void {
  show(next);
  void AsyncStorage.setItem(KEY, next).catch(() => undefined);
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useScreenColour = () => useSyncExternalStore(subscribe, () => chosen, () => chosen);

export const F = {
  display: "PlusJakartaSans_800ExtraBold",
  heading: "PlusJakartaSans_700Bold",
  body: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  bold: "DMSans_700Bold",
  mono: "JetBrainsMono_500Medium",
};

/** rgba() helper for translucent tints of a hex colour. */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
