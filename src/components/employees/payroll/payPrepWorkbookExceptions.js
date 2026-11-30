const WEEK = {
  ARRANGEMENT: 'Missing or unverified weekly classification arrangement', ATTENDANCE: 'Attendance discrepancy or open correction',
  NIGHT: 'Review statutory night or overnight workday thresholds', DAILY_LIMIT: 'Missing reviewed daily threshold', SPECIAL: 'Review weekly rest or holiday entitlement',
};
const CONFIG = { DATES: 'Invalid arrangement dates', MISSING: 'No arrangement for this week', OVERLAP: 'Overlapping arrangements', COVERAGE: 'Arrangement does not cover the whole week',
  UNVERIFIED: 'No verified inputs or review reference', UNSUPPORTED: 'Unsupported classification framework', WEEKLY_LIMIT: 'Missing or invalid weekly threshold',
  DAILY_LIMITS: 'Missing or invalid daily thresholds', WINDOWS: 'Missing or invalid rest or holiday windows', HOLIDAY: 'Holiday or holiday eve in this week; confirm holiday windows' };
const PAY = {
  NO_ARRANGEMENT: 'Missing effective employment arrangement', COVERAGE_GAP: 'Employment coverage gap', MONTH_OPEN: 'Month is still open',
  MONTHLY_COMPLETENESS: 'Confirm full-month salary eligibility', MONTHLY_PRORATION: 'Monthly proration not configured', MONTHLY_DIVISOR: 'Missing reviewed monthly divisor',
  MONTHLY_REST: 'Review monthly weekly-rest premiums', GLOBAL_COMPONENT_REVIEW: 'Global overtime component not reviewed', GLOBAL_OVERTIME: 'Reconcile actual overtime with global component',
  GLOBAL_REST: 'Weekly-rest work not covered by global component', GLOBAL_COVERAGE_MISSING: 'Global component covered hours not documented',
  GLOBAL_HOURS_EXCEEDED: 'Actual overtime exceeds hours covered by global component', GLOBAL_DIFFERENCE: 'Overtime value exceeds unreviewed global component',
  DAILY_DEFINITION: 'Paid days counted per verified shift date; confirm the documented work-day definition',
  SHABBAT_UNCONFIRMED: 'Rest-day shifts not yet classified; Shabbat supplement not counted for them',
  SHABBAT_STATUTORY: 'Contractual Shabbat supplement does not replace statutory weekly-rest pay; review the difference',
  RULE_SETTINGS: 'Missing classification settings in employment terms; base pay only, premiums not calculated', DAILY_OVERTIME: 'Review overtime for daily-paid work', NIGHT_RULE: 'Contractual night rule not reviewed', KONAN_RATE: 'Konan duties marked without a configured Konan rate',
  NIGHT_OVERLAP: 'Overlapping sessions affect night allowance', ARRANGEMENT_REVIEW: 'Employment arrangement not fully reviewed',
  PREMIUM_UNKNOWN: 'Hours with no verified premium calculation', NOT_VERIFIED: 'Unverified attendance or open correction', UNRESOLVED_HOURS: 'Unclassified verified hours',
};

export function payrollExceptions(w, p) {
  const weeks = w.review_weeks.flatMap(({ week, reasons, arrangement_issue, unresolved_ms, holiday_ms }) => reasons.map((reason) => ({
    week, issue: (reason === 'ARRANGEMENT' && CONFIG[arrangement_issue]) || WEEK[reason] || reason,
    ms: unresolved_ms || (reason === 'SPECIAL' ? holiday_ms || null : null),
  })));
  const unpriced = p.unpriced || [];
  return [...weeks, ...unpriced.map(({ code, ms }) => ({ issue: PAY[code] || code, ms })),
    ...p.flags.filter((code) => code !== 'REVIEW_WEEKS' && !unpriced.some((u) => u.code === code) && !(code === 'UNRESOLVED_HOURS' && weeks.some((w) => w.ms)))
      .map((code) => ({ issue: PAY[code] || code, ms: code === 'UNRESOLVED_HOURS' ? w.legal.unresolved : null }))];
}