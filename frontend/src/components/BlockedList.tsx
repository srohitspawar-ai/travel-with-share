import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiDelete, apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Blocked } from "@/lib/types";

export default function BlockedList() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["blocks"], queryFn: () => apiGet<Blocked[]>("/me/blocks") });
  const unblock = useMutation({
    mutationFn: (id: string) => apiDelete(`/me/blocks/${id}`),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!q.data?.length) return null;
  return (
    <section data-testid="blocked-list" className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <p className="font-heading text-sm font-bold text-white">Blocked people</p>
      {q.data.map((b) => (
        <div key={b.id} className="flex items-center justify-between text-sm text-slate-200">
          {b.name}
          <Button variant="outline" disabled={unblock.isPending} onClick={() => unblock.mutate(b.id)} className="h-9 border-slate-700">Unblock</Button>
        </div>
      ))}
    </section>
  );
}
