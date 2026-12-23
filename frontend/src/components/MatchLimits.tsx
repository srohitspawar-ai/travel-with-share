import ChoiceField from "@/components/ChoiceField";

const DETOURS = [0.5, 1, 2, 3, 5, 10];
const WINDOWS = [15, 30, 60, 120, 240, 480];
const windowLabel = (v: number) => (v < 60 || v % 30 ? `±${v} min` : `±${v / 60} h`);

export function DetourField({ id, value, onChange }: { id: string; value: number; onChange: (km: number) => void }) {
  return <ChoiceField id={id} label="Maximum extra detour" value={value} options={DETOURS} format={(v) => `${v} km`} onChange={onChange} unit="km" min={0} max={50} />;
}

export function WindowField({ id, value, onChange }: { id: string; value: number; onChange: (min: number) => void }) {
  return <ChoiceField id={id} label="Departure flexibility" value={value} options={WINDOWS} format={windowLabel} onChange={(v) => onChange(Math.round(v))} unit="minutes" min={10} max={720} />;
}
