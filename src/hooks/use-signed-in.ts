import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCurrentUser } from "@/lib/auth/auth.functions";

/** Signed-in state for public pages. Undefined while loading. */
export function useSignedIn(): boolean | undefined {
  const fetchUser = useServerFn(getCurrentUser);
  const query = useQuery({
    queryKey: ["public-current-user"],
    queryFn: () => fetchUser(),
    retry: false,
    staleTime: 60_000,
  });
  if (query.isLoading) return undefined;
  return Boolean(query.data);
}
