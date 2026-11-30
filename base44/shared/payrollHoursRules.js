// Reusable statutory classification inputs, configured once on the worker's effective-dated employment arrangement
// (ניהול עובדים → הגדרות מתקדמות) instead of a per-date PayrollHoursArrangement. Nothing is defaulted:
// a Sun–Sat week gets a derived classification record only when
//   • every arrangement touching the week has all required settings explicitly entered,
//   • together they cover the whole week with identical settings.
// A week containing a listed holiday or holiday eve is derived as BLOCKED (hours stay unclassified for review).
import { addDays, localToUtcMs } from './workScheduleReport.js';

const LAW = 'IL_HOURS_OF_WORK_AND_REST_LAW';
const OT_OK = ['STATUTORY_RULES_APPLY', 'DOCUMENTED_ARRANGEMENT_REVIEWED'];
export const REST_WEEKDAY = { SUNDAY: 0, FRIDAY: 5, SATURDAY: 6 };
const REQUIRED = ['daily_regular_hours', 'weekly_regular_hours', 'weekly_rest_start', 'weekly_rest_hours'];
const SIGNATURE = ['weekly_rest_day', ...REQUIRED, 'rest_eve_regular_hours', 'night_regular_hours'];
const minutes = (h) => Math.round(h * 60);
const blank = (v) => v == null || v === '';

// Exact settings still missing before this arrangement's hours can be classified automatically.
export function ruleGaps(a) {
  const gaps = [];
  if (a.legal_framework !== LAW) gaps.push('legal_framework');
  if (!OT_OK.includes(a.overtime_review_status)) gaps.push('overtime_review_status');
  if (!a.holiday_calendar || a.holiday_calendar === 'REQUIRES_REVIEW') gaps.push('holiday_calendar');
  if (!a.weekly_rest_day) gaps.push('weekly_rest_day');
  for (const k of REQUIRED) if (blank(a[k])) gaps.push(k);
  return gaps;
}

// Employer-defined weekly rest: starts at weekly_rest_start on the day before the rest day and lasts weekly_rest_hours
// (validated ≥ 36 and covering the whole rest day). Neighbouring weeks are included for shifts that cross the week edge.
function restWindows(a, week) {
  return [-7, 0, 7].map((offset) => {
    const restDay = addDays(week, REST_WEEKDAY[a.weekly_rest_day] + offset);
    const start = localToUtcMs(addDays(restDay, -1), a.weekly_rest_start);
    return { kind: 'weekly_rest', start_at: new Date(start).toISOString(), end_at: new Date(start + a.weekly_rest_hours * 3_600_000).toISOString() };
  });
}

export function derivedHoursArrangements(employmentRows, range, holidayDates = []) {
  const holidays = new Set(holidayDates), out = [], byWorker = new Map();
  for (const a of employmentRows) {
    if (a.status === 'VOIDED') continue;
    if (!byWorker.has(a.worker_profile_id)) byWorker.set(a.worker_profile_id, []);
    byWorker.get(a.worker_profile_id).push(a);
  }
  for (const [worker, list] of byWorker) for (let week = range.from; week <= range.through; week = addDays(week, 7)) {
    const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    const touching = list.filter((a) => a.effective_from <= dates[6] && (!a.effective_through || a.effective_through >= week));
    if (!touching.length || touching.some((a) => ruleGaps(a).length)) continue;
    const covered = dates.every((d) => touching.some((a) => a.effective_from <= d && (!a.effective_through || a.effective_through >= d)));
    if (!covered || new Set(touching.map((a) => JSON.stringify(SIGNATURE.map((k) => a[k] ?? null)))).size > 1) continue;
    const a = touching[0], restEve = addDays(week, REST_WEEKDAY[a.weekly_rest_day] - 1);
    out.push({ worker_profile_id: worker, effective_from: week, effective_through: dates[6], rule: 'IL_SECTION_16_SUN_SAT', derived_from: touching.map((x) => x.id),
      inputs_verified: true, review_reference: a.review_reference || 'הגדרות סיווג בתנאי ההעסקה', weekly_regular_minutes: minutes(a.weekly_regular_hours),
      ...(blank(a.night_regular_hours) ? {} : { night_regular_minutes: minutes(a.night_regular_hours) }),
      daily_limits: dates.map((d) => ({ date: d, regular_minutes: minutes(d === restEve && !blank(a.rest_eve_regular_hours) ? a.rest_eve_regular_hours : a.daily_regular_hours) })),
      special_windows: restWindows(a, week), ...(dates.some((d) => holidays.has(d) || holidays.has(addDays(d, 1))) ? { blocked: 'HOLIDAY' } : {}) });
  }
  return out;
}

// Explicit per-worker PayrollHoursArrangement records stay authoritative; derived rules fill in for everyone else.
export function mergeHoursRules(explicit, derived) {
  const own = new Set(explicit.map((p) => p.worker_profile_id));
  return [...explicit, ...derived.filter((p) => !own.has(p.worker_profile_id))];
}