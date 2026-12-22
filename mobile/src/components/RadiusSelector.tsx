import { useState } from "react";
import { View } from "react-native";
import { formatDistanceM } from "@/lib/format";
import { C } from "@/lib/theme";
import { Chip, Field, Row, styles, T } from "./ui";

export const RADIUS_PRESETS_M = [100, 250, 500, 1000, 2000, 5000, 10000, 20000];
const MIN_M = 100;
const MAX_M = 20000;

/** Independent radius control: presets 100 m → 20 km plus a custom value (m or km). */
export default function RadiusSelector({ id, label, value, onChange, color = C.sky }: { id: string; label: string; value: number; onChange: (m: number) => void; color?: string }) {
  const [custom, setCustom] = useState(!RADIUS_PRESETS_M.includes(value));
  const [unit, setUnit] = useState<"m" | "km">(value >= 1000 ? "km" : "m");
  const [draft, setDraft] = useState(String(unit === "km" ? value / 1000 : value));
  const [error, setError] = useState<string | null>(null);

  const applyCustom = (raw: string, u: "m" | "km") => {
    setDraft(raw);
    const n = Number(raw.replace(",", "."));
    if (!raw || Number.isNaN(n)) return setError("Enter a number");
    const m = Math.round(u === "km" ? n * 1000 : n);
    if (m < MIN_M || m > MAX_M) return setError("Between 100 m and 20 km");
    setError(null);
    onChange(m);
  };

  return (
    <View style={{ gap: 8 }} testID={`radius-${id}`}>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="h3">{label}</T>
        <T v="mono" testID={`radius-${id}-value`}>{formatDistanceM(value)}</T>
      </Row>
      <View style={styles.wrapRow}>
        {RADIUS_PRESETS_M.map((m) => (
          <Chip key={m} testID={`radius-${id}-preset-${m}`} label={formatDistanceM(m)} color={color} active={!custom && value === m} onPress={() => { setCustom(false); setError(null); onChange(m); }} />
        ))}
        <Chip testID={`radius-${id}-custom-toggle`} label="Custom" color={color} active={custom} onPress={() => { setCustom(true); setDraft(String(unit === "km" ? value / 1000 : value)); }} />
      </View>
      {custom ? (
        <Row>
          <Field testID={`radius-${id}-custom-input`} keyboardType="decimal-pad" mono value={draft} onChangeText={(t) => applyCustom(t, unit)} style={{ width: 120 }} />
          {(["m", "km"] as const).map((u) => (
            <Chip key={u} testID={`radius-${id}-unit-${u}`} label={u} active={unit === u} color={color} onPress={() => { setUnit(u); setDraft(String(u === "km" ? value / 1000 : value)); }} />
          ))}
          {error ? <T v="tiny" color={C.roseText} testID={`radius-${id}-error`}>{error}</T> : null}
        </Row>
      ) : null}
    </View>
  );
}
