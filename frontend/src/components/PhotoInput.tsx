import { toast } from "sonner";
import { Camera, CheckCircle2 } from "lucide-react";
import { shrinkPhoto } from "@/lib/goods";

/** Take or choose a photo. */
export default function PhotoInput({ label, value, onChange, testId }: { label: string; value: string; onChange: (v: string) => void; testId: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-600 p-3">
      {value ? <img src={value} alt="" className="size-14 rounded-lg object-cover" /> : <span className="flex size-14 items-center justify-center rounded-lg bg-slate-800"><Camera className="size-6 text-slate-300" /></span>}
      <span className="min-w-0 flex-1 text-sm text-white">{label}</span>
      {value && <CheckCircle2 className="size-5 text-emerald-400" />}
      <input
        type="file"
        accept="image/*"
        data-testid={testId}
        className="sr-only"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            onChange(await shrinkPhoto(file));
          } catch {
            toast.error("Could not read that photo. Try a JPG or PNG.");
          }
        }}
      />
    </label>
  );
}
