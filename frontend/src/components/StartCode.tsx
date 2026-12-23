import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { StartState } from "@/lib/types";

/** Rider tells the code at pickup, ride owner types it. Used on every ride, so both know they met the right person. */
export default function StartCode({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const qc = useQueryClient();
  const key = ["start-code", connectionId];
  const url = `/connections/${connectionId}/start`;
  const q = useQuery({ queryKey: key, queryFn: () => apiGet<StartState>(url), refetchInterval: 10_000 });
  const [code, setCode] = useState("");
  const start = useMutation({
    mutationFn: () => apiPost<StartState>(url, { code }),
    onSuccess: (s) => {
      qc.setQueryData(key, s);
      toast.success("Code matched — ride started");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not check the code")),
  });
  const s = q.data;
  if (!s) return null;
  if (s.started)
    return (
      <p data-testid="ride-started" className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 font-semibold text-emerald-300">
        <CheckCircle2 className="size-5" /> Ride started
      </p>
    );
  return (
    <section data-testid="start-code" className="space-y-2 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 text-center">
      <p className="flex items-center justify-center gap-2 font-heading font-bold text-white"><KeyRound className="size-5 text-sky-300" /> Ride start code</p>
      {s.role === "rider" ? (
        <>
          <p data-testid="start-code-value" className="font-mono text-4xl font-bold tracking-[0.4em] text-white">{s.code}</p>
          <p className="text-xs text-slate-300">Tell this to {otherName} only when you meet at the pickup.</p>
        </>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start.mutate();
          }}
        >
          <p className="text-xs text-slate-300">At pickup, ask {otherName} for the 4-digit code.</p>
          <Input data-testid="start-code-input" value={code} inputMode="numeric" maxLength={4} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="0000" className="h-12 border-slate-700 bg-slate-900 text-center font-mono text-2xl tracking-[0.4em]" />
          <Button data-testid="start-code-submit" type="submit" disabled={code.length !== 4 || start.isPending} className="h-11 w-full bg-sky-500 text-white hover:bg-sky-400">Start ride</Button>
        </form>
      )}
    </section>
  );
}
