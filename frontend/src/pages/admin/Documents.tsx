import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/lib/admin";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { VEHICLE_KINDS, type CarrierDocs } from "@/lib/goods";
import { AdminPage } from "@/company/Shell";

/** Licence, RC and vehicle photo of truck owners who are waiting. */
function Waiting() {
  const acts = !!useAdminMe().data?.permissions.includes("truck_documents:approve");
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
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {q.isError && <p className="text-sm text-(--bad)">{errorMessage(q.error, "Only the admin can see this")}</p>}
      {q.data?.length === 0 && <p className="text-sm text-muted-foreground">Nobody is waiting.</p>}
      {q.data?.map((c) => (
        <div key={c.user_id} className="space-y-2 rounded-xl border border-border bg-card p-4">
          <p className="font-heading font-bold text-foreground">{c.name} · {c.vehicle_number}</p>
          <p className="text-sm text-muted-foreground">{VEHICLE_KINDS[c.vehicle_kind]} · {c.phone}</p>
          {[["Vehicle", c.vehicle_photo], ["Driving licence", c.licence_photo], ["RC", c.rc_photo]].map(([label, src]) => (
            <figure key={label}>
              <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
              <img src={src} alt={label} className="w-full rounded-lg" />
            </figure>
          ))}
          {acts && <div className="grid grid-cols-2 gap-2">
            <Button data-testid="admin-approve" disabled={decide.isPending} onClick={() => decide.mutate({ id: c.user_id, approve: true, note: "" })} className="h-11 bg-emerald-600 text-white hover:bg-emerald-700">Approve</Button>
            <Button data-testid="admin-reject" variant="outline" disabled={decide.isPending} onClick={() => { const note = window.prompt("Why not? The carrier sees this."); if (note !== null) decide.mutate({ id: c.user_id, approve: false, note }); }} className="h-11 border-border">Reject</Button>
          </div>}
        </div>
      ))}
    </div>
  );
}

export default function Documents() {
  return <AdminPage title="Truck documents" needs="truck_documents:view" testId="goods-admin"><Waiting /></AdminPage>;
}
