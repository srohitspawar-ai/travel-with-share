import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiPost } from "./api";
import { errorMessage } from "./format";
import { toast } from "./toast";
import type { Connection } from "./types";

export function useConnectionAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "accept" | "decline" | "cancel" }) => apiPost<Connection>(`/connections/${id}/${action}`),
    onSuccess: (c, { action }) => {
      toast.success(action === "accept" ? "Accepted — now agree on the pickup and fare" : action === "decline" ? "Request declined" : "Request cancelled");
      qc.invalidateQueries({ queryKey: ["connections"] });
      qc.invalidateQueries({ queryKey: ["connection", c.id] });
      qc.invalidateQueries({ queryKey: ["rides"] });
      qc.invalidateQueries({ queryKey: ["matches"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
