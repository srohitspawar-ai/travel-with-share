import ChoiceField from "@/components/ChoiceField";
import { formatDistanceM } from "@/lib/format";

export const RADIUS_PRESETS_M = [100, 250, 500, 1000, 2000, 5000, 10000, 20000];

/** Search radius: 100 m → 20 km from the list, or a typed value in km. */
export default function RadiusSelector({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (m: number) => void }) {
  return <ChoiceField id={`radius-${id}`} label={label} value={value} options={RADIUS_PRESETS_M} format={formatDistanceM} onChange={(m) => onChange(Math.round(m))} unit="km" min={100} max={20000} scale={1000} />;
}
