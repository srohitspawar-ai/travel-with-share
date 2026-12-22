import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Phone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { ContactShare, ContactState } from "@/lib/types";

/** Phone numbers are exchanged only after BOTH travellers agree (server-enforced). */
export default function ContactPanel({ connectionId, otherName }: { connectionId: string; otherName: string }) {
  const qc = useQueryClient();
  const key = ["contact", connectionId];
  const q = useQuery({ queryKey: key, queryFn: () => apiGet<ContactState>(`/connections/${connectionId}/contact`), refetchInterval: 10_000 });
  const [phone, setPhone] = useState("");
  const done = (s: ContactState) => qc.setQueryData(key, s);
  const share = useMutation({
    mutationFn: (b: ContactShare) => apiPut<ContactState>(`/connections/${connectionId}/contact`, b),
    onSuccess: (s) => {
      done(s);
      toast.success(s.contacts.length ? "Phone numbers exchanged" : `Saved — ${otherName} sees it once they agree too`);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not share your number")),
  });
  const withdraw = useMutation({
    mutationFn: () => apiDelete<ContactState>(`/connections/${connectionId}/contact`),
    onSuccess: (s) => {
      done(s);
      toast.success("Your number is hidden again");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const s = q.data;

  return (
    <section data-testid="contact-panel" className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="size-4 text-emerald-400" />
        <h3 className="font-heading text-sm font-bold text-white">Share phone numbers</h3>
      </div>
      <p className="text-xs text-slate-400">Numbers are shown only when you and {otherName} both agree. You can withdraw any time.</p>
      {q.isLoading && <Loader2 className="size-4 animate-spin text-slate-500" />}
      {q.isError && <p className="text-xs text-rose-300">Could not load contact sharing right now.</p>}
      {s && s.contacts.length > 0 && (
        <ul data-testid="contact-shared-list" className="space-y-2">
          {s.contacts.map((c) => (
            <li key={c.user_id} className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-2 text-sm">
              <span className="text-slate-300">{c.is_me ? "You" : c.name}</span>
              {c.is_me ? (
                <span className="font-mono text-slate-400" data-testid="contact-my-phone">{c.phone}</span>
              ) : (
                <a data-testid="contact-other-phone" href={`tel:${c.phone.replace(/[\s-]/g, "")}`} className="flex items-center gap-1 font-mono text-emerald-300 hover:text-emerald-200">
                  <Phone className="size-3.5" /> {c.phone}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {s && !s.contacts.length && (
        <p data-testid="contact-status" className="text-sm text-slate-300">
          {s.my_consent && !s.other_consented && `You agreed. Waiting for ${otherName} to agree.`}
          {!s.my_consent && s.other_consented && `${otherName} agreed to share. Share yours to see each other's number.`}
          {!s.my_consent && !s.other_consented && "Nobody has shared a number yet."}
        </p>
      )}
      {s && !s.my_consent && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            share.mutate({ phone });
          }}
        >
          <Input data-testid="contact-phone-input" type="tel" inputMode="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} className="border-slate-700 bg-slate-900" />
          <Button data-testid="contact-share-button" type="submit" disabled={share.isPending || phone.trim().length < 7} className="bg-emerald-500 text-white hover:bg-emerald-400">
            {share.isPending && <Loader2 className="size-4 animate-spin" />} I agree, share
          </Button>
        </form>
      )}
      {s?.my_consent && (
        <Button data-testid="contact-withdraw-button" variant="outline" size="sm" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
          Stop sharing my number
        </Button>
      )}
    </section>
  );
}
