import { useState } from "react";
import { Input } from "@/components/ui/input";
import { isMobile, MOBILE_HINT } from "@/lib/format";

/** Mobile number box: says what is wrong under the box once the person leaves it. */
export default function PhoneInput({ value, onChange, placeholder, testId, required, showMissing }: { value: string; onChange: (v: string) => void; placeholder: string; testId: string; required?: boolean; showMissing?: boolean }) {
  const [left, setLeft] = useState(false);
  const digits = value.replace(/\D/g, "").length;
  const wrong = (showMissing || (left && value !== "")) && !isMobile(value);
  return (
    <div>
      <Input
        data-testid={testId}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        maxLength={16}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d+\s-]/g, ""))}
        onBlur={() => setLeft(true)}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-required={required}
        aria-invalid={wrong}
        className={`h-11 bg-slate-900 ${wrong ? "border-rose-500" : "border-slate-700"}`}
      />
      {wrong && <p data-testid={`${testId}-error`} className="pt-1 text-xs text-rose-300">{MOBILE_HINT}{digits > 0 && digits < 10 ? ` (you typed ${digits})` : ""}</p>}
    </div>
  );
}
