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

// Confidential pay preparation (server returns 403 to anyone outside the employment allowlist).
export function usePayrollPrep(month, workerId) {
  const who = useKey();
  return useQuery({ queryKey: ["employment", who, "payroll", month, workerId],
    queryFn: () => call({ action: "payroll", month, ...(workerId ? { worker_id: workerId } : {}) }), enabled: !!who, gcTime: 0, retry: false });
}

export function useEmploymentMutation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: call, onSuccess: () => qc.invalidateQueries({ queryKey: ["employment"] }) });
}

// Read-only check of an arrangement change (nothing is saved, so no cache invalidation).
export function useEmploymentPreview() {
  return useMutation({ mutationFn: (payload) => call({ ...payload, action: "preview" }).then((r) => r.preview) });
}

export function useWorkerProfiles(enabled) {
  return useQuery({ queryKey: ["workerManagement"], queryFn: async () => (await invokeWorkforce("manageWorkerProfiles", { action: "list" })).workers, enabled: !!enabled });
}