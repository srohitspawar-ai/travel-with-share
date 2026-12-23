import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flag, Loader2, Siren } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet, apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/format";
import type { StartState } from "@/lib/types";

// The first question is always the safety one.
const QUESTIONS = {
  rider: ["Did you reach safely?", "Do you have your phone and bags?", "Did you pay the ride owner?"],
  driver: ["Did you both reach safely?", "Did your rider take all their things?", "Did you get your money?"],
};

/** Joiner or ride owner, after the pickup: a few safety questions, then end the ride. */
export default function EndRide({ connectionId }: { connectionId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const start = useQuery({ queryKey: ["start-code", connectionId], queryFn: () => apiGet<StartState>(`/connections/${connectionId}/start`), refetchInterval: 10_000 });
  const end = useMutation({
    mutationFn: () => apiPost(`/connections/${connectionId}/complete`),
    onSuccess: () => {
      setOpen(false);
      qc.invalidateQueries();
      toast.success("Ride completed — please rate your ride");
      // The ride page shows the star rating at the top.
      navigate(`/requests/${connectionId}`);
      window.scrollTo(0, 0);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not end the ride")),
  });
  if (!start.data?.started) return null;

  const questions = QUESTIONS[start.data.role];
  const unsafe = answers[0] === false;
  const allAnswered = questions.every((_, i) => answers[i] !== undefined);
  return (
    <>
      <Button type="button" data-testid="end-ride-button" onClick={() => { setAnswers([]); setOpen(true); }} className="h-14 w-full bg-emerald-500 text-base font-bold text-white hover:bg-emerald-400">
        <Flag className="size-5" /> End ride
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="end-ride-dialog" className="border-slate-800 bg-[#111827]">
          <DialogHeader>
            <DialogTitle>Do you really want to end this ride?</DialogTitle>
            <DialogDescription>Please answer these first.</DialogDescription>
          </DialogHeader>
          {questions.map((q, i) => (
            <div key={q} className="flex items-center justify-between gap-3">
              <p className="text-sm text-white">{q}</p>
              <div className="flex shrink-0 gap-1.5">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    data-testid={`end-q${i}-${v ? "yes" : "no"}`}
                    aria-pressed={answers[i] === v}
                    onClick={() => setAnswers((a) => Object.assign([...a], { [i]: v }))}
                    className={cn("min-h-10 min-w-12 rounded-lg border px-3 text-sm font-semibold", answers[i] !== v ? "border-slate-700 text-slate-400" : v ? "border-emerald-500 bg-emerald-500/20 text-emerald-200" : "border-rose-500 bg-rose-500/20 text-rose-200")}
                  >
                    {v ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {unsafe && (
            <div data-testid="end-ride-unsafe" className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-100">
              <p>If you are in danger, call 112 now. The ride stays open so your trip link keeps working. You can also use “Report or block” on the ride page.</p>
              <a href="tel:112" className="flex h-11 items-center justify-center gap-2 rounded-lg bg-rose-600 font-bold text-white"><Siren className="size-4" /> Call 112</a>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" data-testid="end-ride-cancel" variant="outline" onClick={() => setOpen(false)} className="h-11 border-slate-700">Not yet</Button>
            <Button type="button" data-testid="end-ride-confirm" disabled={!allAnswered || unsafe || end.isPending} onClick={() => end.mutate()} className="h-11 bg-emerald-500 text-white hover:bg-emerald-400">
              {end.isPending && <Loader2 className="size-4 animate-spin" />} Yes, end ride
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
