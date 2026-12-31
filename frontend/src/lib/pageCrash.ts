/** A page that crashes goes blank. This puts one line in the server's log, so the team knows. */
export function tellServer(error: unknown, info: { componentStack?: string }): void {
  console.error(error);
  if (!import.meta.env.PROD) return;
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const part = info.componentStack?.trim().split("\n")[0].trim().split(" (")[0] ?? "";
  fetch("/api/client-errors", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page: window.location.pathname.slice(0, 300), error: text.slice(0, 300), part: part.slice(0, 100) }),
  }).catch(() => undefined);
}
