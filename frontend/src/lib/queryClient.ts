import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/** Ask again when the network or the server had trouble, not when the server answered "no". */
export const askAgain = (failed: number, error: unknown) => failed < 3 && !(error instanceof ApiError && [400, 403, 404, 409, 422].includes(error.status));

// Exported so lib/session can wipe it at session boundaries — cached data outlives logout.
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: askAgain } } });
