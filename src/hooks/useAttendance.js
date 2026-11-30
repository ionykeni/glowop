import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { invokeWorkforce } from "@/lib/workforceApi";
import { useToast } from "@/components/ui/use-toast";

// The server is the source of truth: identity, timestamps and the running session all come from it.
export function useAttendanceStatus() {
  return useQuery({
    queryKey: ["attendance", "status"],
    queryFn: () => invokeWorkforce("attendanceClock", { action: "status" }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

// One click = one request id; the server deduplicates and serializes per worker.
export function useClockAction() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (action) => invokeWorkforce("attendanceClock", { action, request_id: crypto.randomUUID() }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["attendance"] }),
    onError: (e) => toast({ title: e.message, variant: "destructive" }),
  });
}

export function useCorrection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (payload) => invokeWorkforce("correctAttendance", { ...payload, request_id: crypto.randomUUID() }),
    onSuccess: (res, payload) => toast({ title: payload.action === "set_konan" ? "סימון הכוננות עודכן" : res?.pending ? "הבקשה נשלחה לאישור מנהל" : "השעות נשמרו" }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["attendance"] }); qc.invalidateQueries({ queryKey: ["employment"] }); },
  });
}

// cancel_request (employee) / approve_request / reject_request (manager). One click = one idempotency key.
export function useRequestAction() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const done = { cancel_request: "הבקשה בוטלה", approve_request: "הבקשה אושרה והשעות עודכנו", reject_request: "הבקשה נדחתה" };
  return useMutation({
    mutationFn: ({ action, id, note }) => invokeWorkforce("correctAttendance", { action, correction_request_id: id, note, request_id: crypto.randomUUID() }),
    onSuccess: (_res, v) => toast({ title: done[v.action] }),
    onError: (e) => toast({ title: e.message, variant: "destructive" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["attendance"] }),
  });
}

// 13-hour review decision (CONFIRM_13H / SET_END). Refreshes attendance, payroll-hours and pay-preparation views.
export function useResolveAutoClose() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (payload) => invokeWorkforce("correctAttendance", { action: "resolve_auto_close", ...payload, request_id: crypto.randomUUID() }),
    onSuccess: () => toast({ title: "השעות אושרו ונספרות כשעות מאומתות" }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["attendance"] }); qc.invalidateQueries({ queryKey: ["employment"] }); },
  });
}

const read = (action, extra) => invokeWorkforce("getAttendance", { action, ...extra });

export function useReviewQueue() {
  return useQuery({ queryKey: ["attendance", "review-queue"], queryFn: () => read("review_queue"), refetchInterval: 60_000 });
}

export function useMyMonth(month) {
  return useQuery({ queryKey: ["attendance", "month", month], queryFn: () => read("my_month", { month }), placeholderData: keepPreviousData });
}

export function useRecordAudit(recordId) {
  return useQuery({ queryKey: ["attendance", "audit", recordId], queryFn: () => read("record_audit", { record_id: recordId }), enabled: !!recordId });
}

export function useManagerDay(filters) {
  return useQuery({ queryKey: ["attendance", "day", filters], queryFn: () => read("manager_day", { filters }), placeholderData: keepPreviousData, refetchInterval: 60_000 });
}

export function useMyRequests() {
  return useQuery({ queryKey: ["attendance", "my-requests"], queryFn: () => read("my_requests") });
}

// Also used by the top menu for the manager attention indicator (the server returns 403 to non-managers).
export function useManagerRequests(options = {}) {
  return useQuery({ queryKey: ["attendance", "manager-requests"], queryFn: () => read("manager_requests"), refetchInterval: 60_000, ...options });
}

export function useAttendanceReport(filters) {
  return useQuery({ queryKey: ["attendance", "report", filters], queryFn: () => read("report", { filters }), placeholderData: keepPreviousData });
}