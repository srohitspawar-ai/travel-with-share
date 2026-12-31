import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { C, F, tint, themed } from "@/lib/theme";
import type { Tone } from "@/lib/format";

type Variant = "h1" | "h2" | "h3" | "body" | "small" | "tiny" | "mono" | "label";
const TEXT: Record<Variant, TextStyle> = themed(() => ({
  h1: { fontFamily: F.display, fontSize: 26, lineHeight: 32, color: C.text },
  h2: { fontFamily: F.heading, fontSize: 18, lineHeight: 24, color: C.text },
  h3: { fontFamily: F.heading, fontSize: 15, lineHeight: 20, color: C.text },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.text },
  small: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted },
  tiny: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: C.muted },
  mono: { fontFamily: F.mono, fontSize: 14, color: C.text },
  label: { fontFamily: F.bold, fontSize: 12, letterSpacing: 0.8, textTransform: "uppercase", color: C.muted },
}));

export function T({ v = "body", color, style, children, testID, lines }: { v?: Variant; color?: string; style?: StyleProp<TextStyle>; children: React.ReactNode; testID?: string; lines?: number }) {
  return (
    <Text testID={testID} numberOfLines={lines} style={[TEXT[v], color ? { color } : null, style]}>
      {children}
    </Text>
  );
}

export function Screen({ children, onRefresh, refreshing = false, testID }: { children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean; testID?: string }) {
  // How far down the page starts, so the keyboard pushes a box up by exactly the right amount.
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const [top, setTop] = useState(0);
  return (
    <View ref={box} style={{ flex: 1, backgroundColor: C.page }} onLayout={() => box.current?.measureInWindow((_x, y) => setTop(y || 0))}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={{ flex: 1 }}>
    <ScrollView
      testID={testID}
      style={{ flex: 1, backgroundColor: C.page }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.sky} colors={[C.sky]} /> : undefined}
    >
      {children}
    </ScrollView>
    </KeyboardAvoidingView>
    </View>
  );
}

export function Card({ children, style, tone, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tone?: string; testID?: string }) {
  return (
    <View testID={testID} style={[styles.card, tone ? { borderColor: tint(tone, 0.4), backgroundColor: tint(tone, 0.07) } : null, style]}>
      {children}
    </View>
  );
}

export function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  return (
    <Card testID={testID}>
      <T v="label">{title}</T>
      {children}
    </Card>
  );
}

export function Collapsible({ title, note, children, testID }: { title: string; note: string; children: React.ReactNode; testID: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T v="label">{title}</T>
          <T v="tiny">{note}</T>
        </View>
        <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color={C.muted} />
      </Pressable>
      {open ? children : null}
    </Card>
  );
}

type BtnVariant = "primary" | "success" | "outline" | "ghost" | "danger" | "amber" | "indigo" | "whatsapp" | "light";
const BTN: Record<BtnVariant, { bg: string; fg: string; border?: string }> = themed(() => ({
  primary: { bg: C.sky, fg: "#fff" },
  success: { bg: C.emerald, fg: "#fff" },
  outline: { bg: "transparent", fg: C.text, border: C.line },
  ghost: { bg: "transparent", fg: C.roseText },
  danger: { bg: C.rose, fg: "#fff" },
  amber: { bg: C.amber, fg: "#0B1120" },
  indigo: { bg: C.indigo, fg: "#fff" },
  whatsapp: { bg: C.whatsapp, fg: "#07210F" },
  light: { bg: "#fff", fg: "#000" },
}));

export function Btn({ label, onPress, variant = "primary", icon, loading, disabled, testID, style, big, accessibilityLabel }: { accessibilityLabel?: string; label: string; onPress: () => void; variant?: BtnVariant; icon?: keyof typeof Feather.glyphMap; loading?: boolean; disabled?: boolean; testID?: string; style?: StyleProp<ViewStyle>; big?: boolean }) {
  const s = BTN[variant];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (label || undefined)}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: s.bg, borderColor: s.border ?? s.bg, minHeight: big ? 52 : 44, opacity: off ? 0.5 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={s.fg} /> : icon ? <Feather name={icon} size={big ? 18 : 16} color={s.fg} /> : null}
      {label ? <Text style={{ color: s.fg, fontFamily: F.bold, fontSize: big ? 16 : 14, flexShrink: 1 }} numberOfLines={1}>{label}</Text> : null}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color = C.sky, testID, disabled }: { label: string; active: boolean; onPress: () => void; color?: string; testID?: string; disabled?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: active ? color : C.line, backgroundColor: active ? tint(color, 0.15) : "transparent", opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={{ fontFamily: F.medium, fontSize: 12, color: active ? C.text : C.muted }}>{label}</Text>
    </Pressable>
  );
}

export function Chips<V extends string | number>({ id, options, value, onChange, label, color }: { id: string; options: V[]; value: V; onChange: (v: V) => void; label: (v: V) => string; color?: string }) {
  return (
    <View style={styles.wrapRow}>
      {options.map((o) => (
        <Chip key={String(o)} testID={`${id}-${o}`} label={label(o)} active={value === o} onPress={() => onChange(o)} color={color} />
      ))}
    </View>
  );
}

export function Field({ label, suffix, mono, testID, style, ...rest }: { label?: string; suffix?: string; mono?: boolean; testID?: string; style?: StyleProp<ViewStyle> } & TextInputProps) {
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <T v="tiny">{label}</T> : null}
      <View style={styles.inputWrap}>
        <TextInput
          testID={testID}
          placeholderTextColor={C.dim}
          style={[styles.input, { fontFamily: mono ? F.mono : F.body }, rest.multiline ? { minHeight: 80, textAlignVertical: "top", paddingTop: 10 } : null]}
          {...rest}
        />
        {suffix ? <T v="tiny" style={{ paddingRight: 12 }}>{suffix}</T> : null}
      </View>
    </View>
  );
}

export function Toggle({ title, sub, value, onChange, color = C.indigo, testID }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void; color?: string; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={[styles.toggleRow, { borderColor: value ? color : C.line, backgroundColor: value ? tint(color, 0.12) : "transparent" }]}>
      <View style={{ flex: 1 }}>
        <T v="h3">{title}</T>
        {sub ? <T v="tiny">{sub}</T> : null}
      </View>
      <View style={[styles.track, { backgroundColor: value ? color : C.line }]}>
        <View style={[styles.knob, { transform: [{ translateX: value ? 18 : 0 }] }]} />
      </View>
    </Pressable>
  );
}

export function Pill({ label, tone, testID }: { label: string; tone: Tone; testID?: string }) {
  return (
    <View testID={testID} style={[styles.pill, { borderColor: tint(tone.base, 0.4), backgroundColor: tint(tone.base, 0.14) }]}>
      <Text style={{ color: tone.fg, fontFamily: F.bold, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

export function Notice({ color, children, testID }: { color: string; children: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={[styles.notice, { borderColor: tint(color, 0.35), backgroundColor: tint(color, 0.1) }]}>
      {typeof children === "string" ? <T v="small" color={C.text}>{children}</T> : children}
    </View>
  );
}

export function Empty({ title, body, cta, testID }: { title: string; body: string; cta?: { label: string; href: string }; testID?: string }) {
  const router = useRouter();
  return (
    <View testID={testID} style={styles.empty}>
      <T v="h3" style={{ textAlign: "center" }}>{title}</T>
      <T v="small" style={{ textAlign: "center" }}>{body}</T>
      {cta ? <Btn testID={`${testID}-cta`} label={cta.label} icon="arrow-right" onPress={() => router.push(cta.href as Href)} style={{ alignSelf: "center", paddingHorizontal: 18 }} /> : null}
    </View>
  );
}

export function Loading({ testID }: { testID?: string }) {
  return (
    <View testID={testID} style={{ paddingVertical: 32, alignItems: "center" }}>
      <ActivityIndicator color={C.sky} />
    </View>
  );
}

export function Row({ children, style, gap = 8, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number; testID?: string }) {
  return <View testID={testID} style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>;
}

export const styles = themed(() => StyleSheet.create({
  card: { backgroundColor: C.panel, borderColor: C.border, borderWidth: 1, borderRadius: 20, padding: 16, gap: 12 },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14 },
  chip: { minHeight: 36, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, justifyContent: "center" },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  inputWrap: { flexDirection: "row", alignItems: "center", backgroundColor: C.input, borderColor: C.line, borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 12, color: C.text, fontSize: 15 },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  track: { width: 42, height: 24, borderRadius: 12, padding: 3 },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#fff" },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  notice: { borderWidth: 1, borderRadius: 12, padding: 10 },
  empty: { borderWidth: 1, borderStyle: "dashed", borderColor: C.line, borderRadius: 20, padding: 24, gap: 8 },
  option: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 2 },
}));
