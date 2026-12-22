import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, F, tint } from "./theme";

type Kind = "success" | "error" | "info";
type Listener = (kind: Kind, message: string) => void;
let listener: Listener | null = null;

/** sonner-style toasts callable from anywhere (mutation callbacks included). */
export const toast = {
  success: (m: string) => listener?.("success", m),
  error: (m: string) => listener?.("error", m),
  info: (m: string) => listener?.("info", m),
};

const COLORS: Record<Kind, string> = { success: C.emerald, error: C.rose, info: C.sky };

export function Toaster() {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<{ kind: Kind; text: string } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (kind, text) => {
      setMsg({ kind, text });
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMsg(null));
      }, 3200);
    };
    return () => {
      listener = null;
    };
  }, [opacity]);

  if (!msg) return null;
  const color = COLORS[msg.kind];
  return (
    <Animated.View
      pointerEvents="none"
      testID="toast"
      style={[styles.wrap, { top: insets.top + 8, opacity, borderColor: tint(color, 0.5), backgroundColor: "#0B1220" }]}
    >
      <Text testID={`toast-${msg.kind}`} style={[styles.text, { color: msg.kind === "error" ? C.roseText : C.text }]}>
        {msg.text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, zIndex: 1000, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, elevation: 8 },
  text: { fontFamily: F.medium, fontSize: 14 },
});
