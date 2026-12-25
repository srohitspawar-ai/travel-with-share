import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { VEHICLE_KINDS, type CarrierDocs } from "@/lib/goods";
import { AdminPage } from "@/components/AdminShell";

/** Licence, RC and vehicle photo of truck owners who are waiting. */
function Waiting() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["goods", "admin"], queryFn: () => apiGet<CarrierDocs[]>("/goods/admin/carriers"), retry: false });
  const decide = useMutation({
    mutationFn: ({ id, approve, note }: { id: string; approve: boolean; note: string }) => apiPost(`/goods/admin/carriers/${id}`, { approve, note }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["goods", "admin"] });
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-3">
      {q.isError && <p className="text-sm text-rose-300">{errorMessage(q.error, "Only the admin can see this")}</p>}
      {q.data?.length === 0 && <p className="text-sm text-slate-400">Nobody is waiting.</p>}
      {q.data?.map((c) => (
        <div key={c.user_id} className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4">
          <p className="font-heading font-bold text-white">{c.name} · {c.vehicle_number}</p>
          <p className="text-sm text-slate-300">{VEHICLE_KINDS[c.vehicle_kind]} · {c.phone}</p>
          {[["Vehicle", c.vehicle_photo], ["Driving licence", c.licence_photo], ["RC", c.rc_photo]].map(([label, src]) => (
            <figure key={label}>
              <figcaption className="text-xs text-slate-400">{label}</figcaption>
              <img src={src} alt={label} className="w-full rounded-lg" />
            </figure>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <Button data-testid="admin-approve" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.user_id, approve: true, note: "" })} className="h-11 bg-emerald-500 text-white hover:bg-emerald-400">Approve</Button>
            <Button data-testid="admin-reject" variant="outline" disabled={decide.isPending} onClick={() => { const note = window.prompt("Why not? The carrier sees this."); if (note !== null) decide.mutate({ id: c.user_id, approve: false, note }); }} className="h-11 border-slate-700">Reject</Button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Documents() {
  return <AdminPage title="Check documents" roles={["admin", "checker"]} testId="goods-admin"><Waiting /></AdminPage>;
}
