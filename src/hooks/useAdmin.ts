import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

interface AdminAccess {
  isAdmin: boolean;
  isSupportAgent: boolean;
}

export const useAdmin = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-access", userId],
    enabled: Boolean(userId),
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<AdminAccess> => {
      const [{ data: adminData, error: adminError }, { data: supportData, error: supportError }] = await Promise.all([
        supabase.rpc("is_current_user_admin"),
        supabase.rpc("is_current_user_support_agent"),
      ]);

      if (adminError) throw adminError;
      if (supportError) throw supportError;
      return { isAdmin: adminData === true, isSupportAgent: supportData === true };
    },
  });

  const refresh = useCallback(async () => {
    await refetch();
  }, [refetch]);

  return {
    isAdmin: data?.isAdmin ?? false,
    isSupportAgent: data?.isSupportAgent ?? false,
    loading: Boolean(userId) && isFetching,
    error: error
      ? "We couldn't verify administrator access. Please try again."
      : null,
    refresh,
  };
};
