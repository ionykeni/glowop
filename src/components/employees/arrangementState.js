// Client-side display helpers over the server-returned arrangement history (display only; the server enforces rules).
export const configStatusOf = (a) => (!a.weekly_rest_day || [a.holiday_calendar, a.legal_framework, a.overtime_review_status, a.global_overtime_review_status,
  a.night_shift_allowance ? a.night_rule_review_status : null].includes("REQUIRES_REVIEW")) ? "REQUIRES_REVIEW" : "COMPLETE";

export function arrangementState(arrangements = [], today) {
  const active = arrangements.filter((a) => a.status !== "VOIDED");
  const byStart = [...active].sort((x, y) => x.effective_from.localeCompare(y.effective_from));
  return {
    current: active.find((a) => a.effective_from <= today && (!a.effective_through || a.effective_through >= today)) || null,
    upcoming: byStart.find((a) => a.effective_from > today) || null,
    latest: byStart.at(-1) || null,
  };
}