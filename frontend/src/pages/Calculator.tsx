import { useState } from "react";
import FareCalculatorForm, { defaultFareInput, FareLiveResult } from "@/components/FareCalculator";
import type { FareInput } from "@/lib/types";

export default function Calculator() {
  const [input, setInput] = useState<FareInput>(defaultFareInput);
  return (
    <div className="space-y-4" data-testid="calculator-page">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-white">Fare sharing calculator</h1>
        <p className="text-sm text-slate-400">Work out a fair split in ₹ — fuel or booked fare, tolls, extra route distance and waiting time.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <FareCalculatorForm value={input} onChange={setInput} />
        </section>
        <section className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <FareLiveResult input={input} />
        </section>
      </div>
    </div>
  );
}
