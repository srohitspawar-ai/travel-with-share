import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search as Glass } from "lucide-react";
import { apiGet } from "@/lib/api";
import type { Hit } from "@/company/api";
import { pagesFor } from "@/company/nav";
import { cn } from "@/lib/utils";

/** Finds pages, employees and customers, but only those this person may open. */
export default function Search({ permissions, role }: { permissions: string[]; role: string }) {
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);
  const found = useQuery({ queryKey: ["admin", "search", q], queryFn: () => apiGet<Hit[]>(`/company/search?q=${encodeURIComponent(q)}`), enabled: q.length >= 2 });
  const pages = q.length >= 2 ? pagesFor(permissions, role).filter((p) => p.title.toLowerCase().includes(q.toLowerCase())) : [];
  const rows = [
    ...pages.map((p) => ({ key: p.id, to: p.to, name: p.title, text: "Page" })),
    ...(found.data ?? []).map((h) => ({ key: h.kind + h.id, to: `/admin/${h.kind === "employee" ? "people" : "customers"}/${encodeURIComponent(h.id)}`, name: h.name, text: h.text })),
  ];
  const go = (to: string) => { setOpen(false); setText(""); navigate(to); };
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Glass className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        data-testid="global-search" role="combobox" aria-expanded={open && q.length >= 2} aria-controls="search-list" aria-label="Search the portal" placeholder="Search people and pages" maxLength={60} value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(at + 1, rows.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
          if (e.key === "Enter" && rows[at]) go(rows[at].to);
        }}
        className="h-10 w-full rounded-lg border border-border bg-muted pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:bg-card md:text-sm" />
      {open && q.length >= 2 && (
        <ul id="search-list" role="listbox" data-testid="search-list" className="absolute top-12 right-0 left-0 z-50 max-h-96 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg">
          {rows.map((r, i) => <li key={r.key} role="option" aria-selected={i === at}><button type="button" onClick={() => go(r.to)} className={cn("block w-full rounded-lg px-3 py-2 text-left hover:bg-muted", i === at && "bg-muted")}><span className="block font-semibold">{r.name}</span><span className="block truncate text-sm text-muted-foreground">{r.text}</span></button></li>)}
          {!rows.length && <li className="px-3 py-4 text-center text-sm text-muted-foreground">{found.isFetching ? "Searching…" : found.isError ? "Search did not work. Try again." : "Nothing found."}</li>}
        </ul>
      )}
    </div>
  );
}
