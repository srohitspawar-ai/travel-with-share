import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatDistanceM } from "@/lib/format";

export const RADIUS_PRESETS_M = [100, 250, 500, 1000, 2000, 5000, 10000, 20000];
const MIN_M = 100;
const MAX_M = 20000;

/** Independent radius control: quick presets 100 m → 20 km plus a custom value (m or km). */
export default function RadiusSelector({
  id,
  label,
  value,
  onChange,
  accent = "sky",
}: {
  id: string;
  label: string;
  value: number;
  onChange: (m: number) => void;
  accent?: "sky" | "emerald";
}) {
  const isPreset = RADIUS_PRESETS_M.includes(value);
  const [custom, setCustom] = useState(!isPreset);
  const [unit, setUnit] = useState<"m" | "km">(value >= 1000 ? "km" : "m");
  const [draft, setDraft] = useState(String(unit === "km" ? value / 1000 : value));
  const [error, setError] = useState<string | null>(null);

  const active = accent === "sky" ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-emerald-500 bg-emerald-500/15 text-emerald-300";

  const applyCustom = (raw: string, u: "m" | "km") => {
    setDraft(raw);
    const n = Number(raw);
    if (!raw || Number.isNaN(n)) return setError("Enter a number");
    const m = Math.round(u === "km" ? n * 1000 : n);
    if (m < MIN_M || m > MAX_M) return setError("Between 100 m and 20 km");
    setError(null);
    onChange(m);
  };

  return (
    <div className="space-y-2" data-testid={`radius-${id}`}>
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium text-slate-200">{label}</p>
        <p data-testid={`radius-${id}-value`} className="font-mono text-sm text-slate-300">
          {formatDistanceM(value)}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {RADIUS_PRESETS_M.map((m) => (
          <button
            key={m}
            type="button"
            data-testid={`radius-${id}-preset-${m}`}
            onClick={() => {
              setCustom(false);
              setError(null);
              onChange(m);
            }}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors",
              !custom && value === m ? active : "border-slate-700 text-slate-400 hover:text-slate-200",
            )}
          >
            {formatDistanceM(m)}
          </button>
        ))}
        <button
          type="button"
          data-testid={`radius-${id}-custom-toggle`}
          onClick={() => {
            setCustom(true);
            setDraft(String(unit === "km" ? value / 1000 : value));
          }}
          className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", custom ? active : "border-slate-700 text-slate-400 hover:text-slate-200")}
        >
          Custom
        </button>
      </div>
      {custom && (
        <div className="flex items-center gap-2">
          <Input
            data-testid={`radius-${id}-custom-input`}
            type="number"
            inputMode="decimal"
            min={unit === "km" ? 0.1 : 100}
            max={unit === "km" ? 20 : 20000}
            step={unit === "km" ? 0.1 : 50}
            value={draft}
            onChange={(e) => applyCustom(e.target.value, unit)}
            className="h-10 w-32 border-slate-700 bg-slate-900 font-mono"
          />
          <div className="flex overflow-hidden rounded-lg border border-slate-700">
            {(["m", "km"] as const).map((u) => (
              <button
                key={u}
                type="button"
                data-testid={`radius-${id}-unit-${u}`}
                onClick={() => {
                  setUnit(u);
                  setDraft(String(u === "km" ? value / 1000 : value));
                }}
                className={cn("h-10 px-3 text-xs", unit === u ? "bg-slate-700 text-white" : "text-slate-400")}
              >
                {u}
              </button>
            ))}
          </div>
          {error && <p data-testid={`radius-${id}-error`} className="text-xs text-rose-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
