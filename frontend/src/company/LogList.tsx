import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import type { LogRow } from "@/company/api";
import { Card, Empty, Failed, FIELD, Loading } from "@/company/ui";
import { apiGet } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What was done, by whom and when. Used by the audit log and by access history. */
export default function LogList({ path }: { path: string }) {
  const q = useQuery({ queryKey: ["admin", "log-list", path], queryFn: () => apiGet<LogRow[]>(path) });
  const [text, setText] = useState("");
  if (q.isError) return <Failed text={errorMessage(q.error, "Could not load the history.")} again={() => void q.refetch()} />;
  if (!q.data) return <Loading />;
  const word = text.trim().toLowerCase();
  const rows = q.data.filter((l) => !word || `${l.action} ${l.actor}`.toLowerCase().includes(word));
  return (
    <Card>
      <div className="relative p-4"><Search className="absolute top-7.5 left-7 size-4 text-muted-foreground" /><input aria-label="Search the history" data-testid="log-search" placeholder="Name or word" value={text} onChange={(e) => setText(e.target.value)} className={cn(FIELD, "pl-9")} /></div>
      {rows.length ? <ul className="divide-y divide-border border-t border-border">{rows.map((l) => <li key={l.id} data-testid="log-row" className="gap-6 px-5 py-3 sm:flex sm:justify-between"><p className="min-w-0 break-words">{l.action}</p><p className="shrink-0 text-sm break-all text-muted-foreground sm:max-w-72 sm:text-right">{l.actor}<span className="block">{formatDeparture(l.created_at)}</span></p></li>)}</ul> : <Empty title={word ? "Nothing matches" : "Nothing yet"} />}
    </Card>
  );
}
