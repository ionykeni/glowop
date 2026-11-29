import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { invokeWorkforce } from "@/lib/workforceApi";

const call = (payload) => invokeWorkforce("manageEmployment", payload);
const useKey = () => { const { user } = useAuth(); return user?.id || user?.email; };

export function useEmploymentAccess() {
  const who = useKey();
  return useQuery({ queryKey: ["employment", who, "access"], queryFn: () => call({ action: "access" }), enabled: !!who, staleTime: 60_000, retry: false });
}

export function useEmploymentSummary(enabled) {
  const who = useKey();
  return useQuery({ queryKey: ["employment", who, "summary"], queryFn: () => call({ action: "summary" }), enabled: !!enabled, gcTime: 0 });
}

export function useEmploymentHistory(workerId) {
  const who = useKey();
  return useQuery({ queryKey: ["employment", who, "history", workerId], queryFn: () => call({ action: "history", worker_id: workerId }), enabled: !!workerId, gcTime: 0 });
}

export function useEmploymentMutation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: () => qc.invalidateQueries({ queryKey: ["employment"] }) });
}

export function useWorkerProfiles(enabled) {
  return useQuery({ queryKey: ["workerManagement"], queryFn: async () => (await invokeWorkforce("manageWorkerProfiles", { action: "list" })).workers, enabled: !!enabled });
}