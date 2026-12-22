// Design tokens from /app/design_guidelines.json (dark "tactical commute" theme).
export const C = {
  page: "#090D14",
  panel: "#111827",
  card: "#1E293B",
  input: "#0F172A",
  border: "#1F2A3C",
  line: "#334155",
  text: "#F8FAFC",
  muted: "#94A3B8",
  dim: "#64748B",
  sky: "#0EA5E9",
  skyText: "#7DD3FC",
  emerald: "#10B981",
  emeraldText: "#6EE7B7",
  amber: "#F59E0B",
  amberText: "#FCD34D",
  rose: "#F43F5E",
  roseText: "#FDA4AF",
  indigo: "#6366F1",
  indigoText: "#C7D2FE",
  fuchsia: "#D946EF",
  fuchsiaText: "#F0ABFC",
  whatsapp: "#25D366",
};

export const F = {
  display: "PlusJakartaSans_800ExtraBold",
  heading: "PlusJakartaSans_700Bold",
  body: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  bold: "DMSans_700Bold",
  mono: "JetBrainsMono_500Medium",
};

/** rgba() helper for translucent tints of a hex colour. */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
