import { useId, useState } from "react";
import { Input } from "@/components/ui/input";

const CUSTOM = "custom";

/** A dropdown of common values with a "Custom" entry where the user types their own. */
export default function ChoiceField({
  id,
  label,
  value,
  options,
  format,
  onChange,
  unit,
  min,
  max,
  scale = 1,
}: {
  id: string;
  label: string;
  value: number;
  options: number[];
  format: (v: number) => string;
  onChange: (v: number) => void;
  /** Unit of the typed number; `scale` converts it to the stored value (km → m is 1000). */
  unit: string;
  min: number;
  max: number;
  scale?: number;
}) {
  const inputId = useId();
  const [custom, setCustom] = useState(!options.includes(value));
  const [draft, setDraft] = useState(String(value / scale));
  const n = Number(draft);
  const invalid = custom && (draft === "" || Number.isNaN(n) || n * scale < min || n * scale > max);

  return (
    <div className="space-y-1.5" data-testid={id}>
      <label htmlFor={inputId} className="block text-sm font-medium text-slate-200">{label}</label>
      <select
        id={inputId}
        data-testid={`${id}-select`}
        value={custom ? CUSTOM : String(value)}
        onChange={(e) => {
          const isCustom = e.target.value === CUSTOM;
          setCustom(isCustom);
          if (isCustom) setDraft(String(value / scale));
          else onChange(Number(e.target.value));
        }}
        className="h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white [color-scheme:var(--scheme)]"
      >
        {options.map((o) => (
          <option key={o} value={o}>{format(o)}</option>
        ))}
        <option value={CUSTOM}>Custom…</option>
      </select>
      {custom && (
        <>
          <div className="flex items-center gap-2">
            <Input
              data-testid={`${id}-custom-input`}
              aria-label={`${label} in ${unit}`}
              type="number"
              inputMode="decimal"
              step="any"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                const v = Math.round(Number(e.target.value) * scale * 100) / 100;
                if (e.target.value !== "" && v >= min && v <= max) onChange(v);
              }}
              className="h-11 border-slate-700 bg-slate-900 font-mono"
            />
            <span className="text-sm text-slate-400">{unit}</span>
          </div>
          {invalid && <p data-testid={`${id}-error`} className="text-xs text-rose-400">Enter {min / scale} to {max / scale} {unit}. Still using {format(value)}.</p>}
        </>
      )}
    </div>
  );
}
