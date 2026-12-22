import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/format";
import type { Gender, Profile } from "@/lib/types";

const OPTIONS: [Gender, string][] = [["female", "Woman"], ["male", "Man"], ["other", "Other"], ["undisclosed", "Prefer not to say"]];

export function useProfile() {
  return useQuery({ queryKey: ["profile"], queryFn: () => apiGet<Profile>("/me/profile") });
}

/** Self-declared gender (not ID-verified) — only used for women-only rides. */
export default function ProfileCard() {
  const qc = useQueryClient();
  const q = useProfile();
  const save = useMutation({
    mutationFn: (gender: Gender) => apiPut<Profile>("/me/profile", { gender }),
    onSuccess: (p) => {
      qc.setQueryData(["profile"], p);
      qc.invalidateQueries({ queryKey: ["rides"] });
      toast.success("Profile updated");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <section data-testid="profile-card" className="space-y-2 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <p className="flex items-center gap-2 font-heading text-sm font-bold text-white">
        <ShieldCheck className="size-4 text-fuchsia-300" /> Women-only rides
      </p>
      <p className="text-xs text-slate-400">Tell us how you identify. Women can broadcast and see women-only rides. Self-declared — not verified with ID.</p>
      <div className="flex flex-wrap gap-1.5">
        {OPTIONS.map(([g, label]) => (
          <button
            key={g}
            type="button"
            data-testid={`profile-gender-${g}`}
            disabled={save.isPending || q.isLoading}
            onClick={() => save.mutate(g)}
            className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", q.data?.gender === g ? "border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-200" : "border-slate-700 text-slate-400 hover:text-slate-200")}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
