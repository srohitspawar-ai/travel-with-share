import { useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { apiGet } from "@/lib/api";
import { C, F, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { ReviewList } from "@/lib/types";
import { Btn, Field, Loading, Row, T } from "./ui";
import { isMobile, MOBILE_HINT } from "@/lib/format";

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/** "Are you sure?" with the phone's own window. */
export function ask(title: string, text: string, yes: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(`${title}\n${text}`)) onYes();
    return;
  }
  Alert.alert(title, text, [{ text: "Go back", style: "cancel" }, { text: yes, style: "destructive", onPress: onYes }]);
}

export function openUrl(url: string) {
  Linking.openURL(url).catch(() => toast.error(url.startsWith("tel:") ? `This phone cannot call. The number is ${url.slice(4)}` : "Could not open this"));
}

export function IconBox({ icon, color, size = 46, dark }: { icon: IconName; color: string; size?: number; dark?: boolean }) {
  return <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: color, alignItems: "center", justifyContent: "center" }}><MaterialCommunityIcons name={icon} size={size * 0.58} color={dark ? C.page : "#fff"} /></View>;
}

/** A big square to tap: icon, name and a few words. */
export function Tile({ icon, color, dark, title, text, onPress, testID }: { icon: IconName; color: string; dark?: boolean; title: string; text: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexGrow: 1, flexBasis: "45%", minHeight: 136, justifyContent: "space-between", gap: 12, borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, padding: 14, opacity: pressed ? 0.8 : 1 })}>
      <IconBox icon={icon} color={color} dark={dark} />
      <View><T v="h2">{title}</T><T v="small" color="#CBD5E1">{text}</T></View>
    </Pressable>
  );
}

export function LinkRow({ icon, title, text, color = "#CBD5E1", onPress, testID, first }: { icon?: keyof typeof Feather.glyphMap; title: string; text?: string; color?: string; onPress: () => void; testID?: string; first?: boolean }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: C.border, opacity: pressed ? 0.7 : 1 })}>
      {icon ? <Feather name={icon} size={24} color={C.sky} /> : null}
      <View style={{ flex: 1 }}><T v="h3">{title}</T>{text ? <T v="small" color={color}>{text}</T> : null}</View>
      <Feather name="chevron-right" size={22} color={C.muted} />
    </Pressable>
  );
}
export const Rows = ({ children }: { children: React.ReactNode }) => <View style={{ borderRadius: 18, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, overflow: "hidden" }}>{children}</View>;

/** Two or three choices side by side. */
export function Segments<V extends string>({ options, value, onChange, id }: { options: readonly (readonly [V, string, number?])[]; value: V; onChange: (v: V) => void; id: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 13, backgroundColor: C.input }}>
      {options.map(([v, label, n]) => (
        <Pressable key={v} testID={`${id}-${v}`} accessibilityRole="button" accessibilityState={{ selected: v === value }} onPress={() => onChange(v)} style={{ flex: 1, minHeight: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5, paddingHorizontal: 4, backgroundColor: v === value ? "#0284C7" : "transparent" }}>
          <T v="small" color={v === value ? "#fff" : "#CBD5E1"} style={{ fontFamily: F.bold, textAlign: "center" }}>{label}</T>
          {n ? <View style={{ minWidth: 20, borderRadius: 10, backgroundColor: C.rose, paddingHorizontal: 5 }}><T v="tiny" color="#fff" style={{ textAlign: "center" }}>{String(n)}</T></View> : null}
        </Pressable>
      ))}
    </View>
  );
}

export function Tick({ checked, onChange, testID, children }: { checked: boolean; onChange: (v: boolean) => void; testID: string; children: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={{ flexDirection: "row", gap: 10, minHeight: 44, alignItems: "flex-start", paddingVertical: 4 }}>
      <Feather name={checked ? "check-square" : "square"} size={24} color={checked ? C.sky : C.muted} />
      <T v="small" color={C.text} style={{ flex: 1 }}>{children}</T>
    </Pressable>
  );
}

/** Mobile number box: says what is wrong under the box once the person leaves it. */
export function PhoneField({ value, onChange, label, testID, showMissing }: { value: string; onChange: (v: string) => void; label: string; testID: string; showMissing?: boolean }) {
  const [left, setLeft] = useState(false);
  const digits = value.replace(/\D/g, "").length;
  const wrong = (showMissing || (left && value !== "")) && !isMobile(value);
  return (
    <View style={{ gap: 4 }}>
      <Field testID={testID} label={label} value={value} onChangeText={(t) => onChange(t.replace(/[^\d+\s-]/g, ""))} onBlur={() => setLeft(true)} keyboardType="phone-pad" autoComplete="off" maxLength={16} />
      {wrong ? <T v="tiny" color={C.roseText} testID={`${testID}-error`}>{`${MOBILE_HINT}${digits > 0 && digits < 10 ? ` (you typed ${digits})` : ""}`}</T> : null}
    </View>
  );
}

/** Five stars. With `onPick` they can be tapped. */
export function Stars({ n, onPick, size = 15, id = "star" }: { n: number; onPick?: (n: number) => void; size?: number; id?: string }) {
  return (
    <Row gap={onPick ? 4 : 1}>
      {[1, 2, 3, 4, 5].map((i) => {
        const star = <MaterialCommunityIcons name={i <= Math.round(n) ? "star" : "star-outline"} size={size} color={i <= Math.round(n) ? C.amber : C.dim} />;
        return onPick ? <Pressable key={i} testID={`${id}-${i}`} accessibilityLabel={`${i} ${i === 1 ? "star" : "stars"}`} onPress={() => onPick(i)} hitSlop={4} style={{ padding: 3 }}>{star}</Pressable> : <View key={i}>{star}</View>;
      })}
    </Row>
  );
}

/** A window from the bottom of the screen. */
export function Sheet({ open, onClose, title, children, testID }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; testID?: string }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, minHeight: 60 }} />
        <View testID={testID} style={{ maxHeight: "85%", backgroundColor: C.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: C.border }}>
          <Row style={{ justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 16 }}><T v="h2" style={{ flex: 1 }}>{title}</T><Pressable accessibilityLabel="Close" testID="sheet-close" onPress={onClose} hitSlop={12}><Feather name="x" size={24} color={C.muted} /></Pressable></Row>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 12 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Stars and how many. Tap to read what other people wrote. */
export function Reviews({ path, average, count, name, testID }: { path: string; average: number; count: number; name: string; testID?: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["reviews", path], queryFn: () => apiGet<ReviewList>(path), enabled: open });
  return (
    <>
      <Pressable testID={testID} accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={8}><Row gap={4}><MaterialCommunityIcons name="star" size={15} color={C.amberText} /><T v="tiny" color={C.amberText} style={{ textDecorationLine: "underline" }}>{`${average.toFixed(1)} (${count}) reviews`}</T></Row></Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Reviews of ${name}`}>
        <Row><T v="h1">{average.toFixed(1)}</T><Stars n={average} size={20} /></Row>
        {q.isLoading ? <Loading /> : null}
        {q.isError ? <T v="small" color={C.roseText}>Could not load the reviews.</T> : null}
        {q.data?.items.map((r, i) => <View key={i} style={{ gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 }}><Row style={{ justifyContent: "space-between" }}><T v="h3">{r.by}</T><Stars n={r.stars} /></Row>{r.comment ? <T v="small">{r.comment}</T> : null}</View>)}
      </Sheet>
    </>
  );
}

/** Finishing something and giving stars: the same box for rides and parcels. */
export function RateBox({ title, tags, busy, onSend }: { title: string; tags?: string[]; busy: boolean; onSend: (stars: number, comment: string | null) => void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  return (
    <View testID="rating-panel" style={{ gap: 12, borderRadius: 20, borderWidth: 1, borderColor: tint(C.amber, 0.4), backgroundColor: tint(C.amber, 0.07), padding: 16 }}>
      <T v="h2">{title}</T>
      <Stars n={stars} onPick={setStars} size={36} id="rating-star" />
      {tags ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{tags.map((t) => <Pressable key={t} onPress={() => setComment((v) => (v.includes(t) ? v : [v.trim(), t].filter(Boolean).join(", ")))} style={{ minHeight: 38, justifyContent: "center", borderRadius: 20, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12 }}><T v="tiny" color={C.text}>+ {t}</T></Pressable>)}</View> : null}
      <Field testID="rating-comment" value={comment} maxLength={300} onChangeText={setComment} placeholder="Write a comment (optional)" />
      <Btn testID="rating-submit" label="Submit rating" variant="amber" disabled={!stars} loading={busy} onPress={() => onSend(stars, comment.trim() || null)} />
    </View>
  );
}
