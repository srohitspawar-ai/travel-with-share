import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { apiGet } from "@/lib/api";

/** The id that rides, requests and messages carry. It is not always the login's own id: somebody who comes back with a
 *  new login and the same email keeps the first one. Without this their own messages look like the other person's. */
export function useMyId(): string {
  const login = useUser().user?.id;
  const q = useQuery({ queryKey: ["my-id", login], queryFn: () => apiGet<{ user_id: string }>("/auth/me"), enabled: !!login, staleTime: Infinity, gcTime: Infinity });
  return q.data?.user_id ?? login ?? "";
}
