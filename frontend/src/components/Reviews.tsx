import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ReviewList } from "@/lib/types";

export function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn("size-3.5", i <= Math.round(n) ? "fill-amber-400 text-amber-400" : "text-slate-600")} />
      ))}
    </span>
  );
}

/** Stars + count. Tap to read what other travellers wrote. */
export default function ReviewsButton({ path, average, count, name, testId }: { path: string; average: number; count: number; name: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["reviews", path], queryFn: () => apiGet<ReviewList>(path), enabled: open });
  return (
    <>
      <button type="button" data-testid={testId} onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 underline decoration-dotted underline-offset-2">
        <Star className="size-3 fill-amber-300" /> {average.toFixed(1)} ({count}) reviews
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="reviews-dialog" className="max-h-[80svh] overflow-y-auto border-slate-800 bg-[#111827]">
          <DialogHeader>
            <DialogTitle>Reviews of {name}</DialogTitle>
          </DialogHeader>
          <p className="flex items-center gap-2 font-heading text-3xl font-bold text-white">
            {average.toFixed(1)} <Stars n={average} />
          </p>
          {q.isLoading && <p className="text-sm text-slate-400">Loading…</p>}
          {q.isError && <p className="text-sm text-rose-300">Could not load the reviews.</p>}
          <ul className="space-y-3">
            {q.data?.items.map((r, i) => (
              <li key={i} className="space-y-1 border-t border-slate-800 pt-3">
                <p className="flex items-center justify-between gap-2 text-sm text-white">
                  <b>{r.by}</b> <Stars n={r.stars} />
                </p>
                {r.comment && <p className="text-sm text-slate-300">{r.comment}</p>}
                <p className="text-[11px] text-slate-500">{new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
