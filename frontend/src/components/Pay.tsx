import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, IndianRupee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPut } from "@/lib/api";
import { errorMessage, formatMoney } from "@/lib/format";
import { upiLinks, type PayTo } from "@/lib/upi";

const CARD = "space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4";

/** One button that opens PhonePe, Google Pay or another UPI app, straight to the owner's UPI ID. */
export function PayButton({ path, note }: { path: string; note: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["pay", path], queryFn: () => apiGet<PayTo>(path), retry: false, refetchInterval: 30_000 });
  const to = q.data;
  if (!to || q.isError) return null;
  if (!to.upi_id)
    return <p data-testid="pay-no-upi" className="text-sm text-slate-300">{to.name} has not added a UPI ID yet. Pay by cash, or ask them to add it.</p>;

  const copy = () => {
    navigator.clipboard?.writeText(to.upi_id!).then(() => toast.success("UPI ID copied"), () => {});
  };
  const links = upiLinks(to, note);
  return (
    <div data-testid="pay-box" className="space-y-3">
      <Button data-testid="pay-button" onClick={() => setOpen(!open)} aria-expanded={open} className="h-14 w-full bg-emerald-500 font-heading text-lg font-bold text-white hover:bg-emerald-400">
        <IndianRupee className="size-5" /> Pay {to.amount ? formatMoney(to.amount, "INR") : to.name}
      </Button>
      {open && (
        <div data-testid="pay-options" className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-3">
          {links.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {links.map((l) => (
                <a key={l.id} href={l.href} data-testid={`pay-${l.id}`} onClick={copy} className="flex min-h-14 items-center justify-center rounded-xl border border-slate-600 bg-slate-800 px-2 text-center font-semibold text-white hover:border-sky-400">{l.label}</a>
              ))}
            </div>
          )}
          <button type="button" data-testid="pay-copy" onClick={copy} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-700 px-3 text-left">
            <span className="min-w-0"><span className="block text-xs text-slate-400">{to.name}&apos;s UPI ID</span><span className="block break-all font-semibold text-white">{to.upi_id}</span></span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-sky-300"><Copy className="size-4" /> Copy</span>
          </button>
          <p className="text-sm text-amber-200">Check the name in your UPI app before you pay.</p>
          <p className="text-sm text-slate-300">{links.length ? "Payment refused? In your UPI app, choose pay to UPI ID, paste it and pay." : "In your UPI app, choose pay to UPI ID and enter this."}</p>
        </div>
      )}
    </div>
  );
}

/** Where the ride or truck owner gets paid. Nothing shows on ride pages once it is saved, except the ID itself. */
export function MyUpi({ compact }: { compact?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-upi"], queryFn: () => apiGet<{ upi_id: string | null }>("/me/upi") });
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (upi_id: string) => apiPut<{ upi_id: string | null }>("/me/upi", { upi_id }),
    onSuccess: (d) => {
      qc.setQueryData(["my-upi"], d);
      setDraft(null);
      toast.success(d.upi_id ? "UPI ID saved" : "UPI ID removed");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!q.data) return null;
  const saved = q.data.upi_id;
  if (saved && draft === null)
    return (
      <section data-testid="my-upi" className={compact ? "flex items-center justify-between gap-3" : `${CARD} flex items-center justify-between gap-3 space-y-0`}>
        <p className="min-w-0 text-sm text-slate-300">You get paid on <b className="block break-all text-white">{saved}</b></p>
        <Button data-testid="my-upi-change" variant="outline" onClick={() => setDraft(saved)} className="h-11 border-slate-700">Change</Button>
      </section>
    );
  const value = draft ?? "";
  return (
    <form data-testid="my-upi-form" className={compact ? "space-y-2" : CARD} onSubmit={(e) => { e.preventDefault(); save.mutate(value.trim()); }}>
      <p className="font-heading font-bold text-white">Add your UPI ID to get paid</p>
      <div className="flex gap-2">
        <Input data-testid="my-upi-input" aria-label="Your UPI ID" value={value} onChange={(e) => setDraft(e.target.value)} placeholder="9876543210@ybl" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={140} className="h-12 border-slate-700 bg-slate-900 text-base" />
        <Button type="submit" data-testid="my-upi-save" disabled={save.isPending || (!value.trim() && !saved)} className="h-12 bg-sky-500 px-5 text-white hover:bg-sky-400">Save</Button>
      </div>
      <p className="text-xs text-slate-400">Find it in PhonePe, Google Pay or Paytm under your profile. Only people who must pay you see it. {saved ? "Clear the box and save to remove it." : ""}</p>
    </form>
  );
}
