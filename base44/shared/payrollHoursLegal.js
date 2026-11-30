// V1 is a classification of verified elapsed time, NOT a pay or entitlement calculator.
// Sources: Hours of Work and Rest Law §§1–3, 7, 16–17, 30; Ministry of Labor guidance
// https://www.gov.il/he/pages/overtime-and-extra-hours and https://www.gov.il/he/pages/weekends-and-holidays
// Daily overtime is determined first; only non-daily-overtime time can fill the weekly ordinary quota.
import { addDays, localToUtcMs } from './workScheduleReport.js';
import { MINUTE, instant, validDate, span } from './payrollHoursCalendar.js';

// Reviewed weekly-rest time carries the rest premium; qualifying daily or weekly overtime adds its tier.
export const emptyLegal = () => ({ regular: 0, overtime125: 0, overtime150: 0, weekly_rest: 0, weekly_rest_ot175: 0, weekly_rest_ot200: 0, holiday: 0, unresolved: 0 });
const minuteLimit = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function reviewedWeek(arrangements, week) {
  const end = addDays(week, 6);
  if (arrangements.some((p) => !validDate(p.effective_from) || !validDate(p.effective_through) || p.effective_from > p.effective_through)) return { issue: 'DATES' };
  const relevant = arrangements.filter((p) => p.effective_from <= end && p.effective_through >= week);
  if (!relevant.length) return { issue: 'MISSING' };
  if (relevant.length > 1) return { issue: 'OVERLAP' };
  const p = relevant[0];
  if (p.effective_from > week || p.effective_through < end) return { issue: 'COVERAGE' };
  if (p.blocked) return { issue: p.blocked };
  if (week < '2018-04-01' || p.rule !== 'IL_SECTION_16_SUN_SAT') return { issue: 'UNSUPPORTED' };
  if (p.inputs_verified !== true || !p.review_reference?.trim()) return { issue: 'UNVERIFIED' };
  if (!minuteLimit(p.weekly_regular_minutes, 1, 2520)) return { issue: 'WEEKLY_LIMIT' };
  if (!Array.isArray(p.daily_limits)) return { issue: 'DAILY_LIMITS' };
  if (!Array.isArray(p.special_windows)) return { issue: 'WINDOWS' };
  const limits = new Map();
  for (const x of p.daily_limits) {
    if (!validDate(x.date) || limits.has(x.date) || !minuteLimit(x.regular_minutes, 0, 600)) return { issue: 'DAILY_LIMITS' };
    limits.set(x.date, x.regular_minutes * MINUTE);
  }
  const windows = p.special_windows.map((w) => ({ start: instant(w.start_at), end: instant(w.end_at), kind: w.kind }));
  if (windows.some((w) => !(w.start < w.end) || !['weekly_rest', 'holiday'].includes(w.kind))) return { issue: 'WINDOWS' };
  // Optional reviewed night-shift threshold (e.g. from the employment arrangement); without it night days block the week.
  const night = minuteLimit(p.night_regular_minutes, 1, 600) ? p.night_regular_minutes * MINUTE : null;
  return { rule: { limits, windows, weekly: p.weekly_regular_minutes * MINUTE, night } };
}

function specialPieces(p, windows) {
  const relevant = windows.filter((w) => span(p.start, p.end, w.start, w.end) > 0);
  const points = [...new Set([p.start, p.end, ...relevant.flatMap((w) => [Math.max(w.start, p.start), Math.min(w.end, p.end)])])].sort((a, b) => a - b);
  return points.slice(1).map((end, i) => {
    const start = points[i];
    const kinds = new Set(relevant.filter((w) => w.start < end && w.end > start).map((w) => w.kind));
    return { start, end, recordId: p.recordId, kind: kinds.size > 1 ? 'unresolved' : [...kinds][0] };
  });
}

// Daily overtime first. Apply the remaining weekly quota to non-daily-overtime ordinary and rest time
// in chronological order. The overtime tier is shared on that date; a minute is assigned only once.
function classifyDay(pieces, limit, add, week) {
  let used = 0, overtime = 0;
  const within = [];
  const tier = (p, ms) => {
    const first = Math.min(ms, Math.max(0, 120 * MINUTE - overtime));
    overtime += ms;
    const rest = p.kind === 'weekly_rest';
    add(p, rest ? 'weekly_rest_ot175' : 'overtime125', first);
    add(p, rest ? 'weekly_rest_ot200' : 'overtime150', ms - first);
  };
  for (const p of [...pieces].sort((a, b) => a.start - b.start)) {
    const len = p.end - p.start, inside = Math.max(0, Math.min(limit - used, len)), over = len - inside;
    used += len;
    if (p.kind === 'holiday' || p.kind === 'unresolved') { add(p, p.kind, len); overtime += over; continue; }
    if (inside) within.push({ p, inside });
    tier(p, over);
  }
  for (const { p, inside } of within) {
    const regular = Math.min(inside, week.remaining);
    week.remaining -= regular;
    add(p, p.kind === 'weekly_rest' ? 'weekly_rest' : 'regular', regular);
    tier(p, inside - regular);
  }
}

// Any of these means a threshold or the time itself is unverified: the whole week stays unresolved (no premiums).
// SPECIAL alone (reviewed rest/holiday windows) is classified but still keeps the week under review.
const BLOCKING = ['ARRANGEMENT', 'ATTENDANCE', 'NIGHT', 'DAILY_LIMIT'];

export function classifyPayrollWeek(week, days, arrangements) {
  const { rule, issue } = reviewedWeek(arrangements, week);
  const result = new Map(), records = new Map();
  const reasons = new Set(), affected = new Map();
  const mark = (reason, date) => {
    reasons.add(reason);
    if (!affected.has(reason)) affected.set(reason, []);
    affected.get(reason).push(date);
  };
  if (!rule) reasons.add('ARRANGEMENT');
  const nightDays = new Set();
  for (const day of days) {
    if (day.review) mark('ATTENDANCE', day.date);
    const night = day.verified.reduce((n, p) => n + span(p.start, p.end, localToUtcMs(day.date), localToUtcMs(day.date, '06:00'))
      + span(p.start, p.end, localToUtcMs(day.date, '22:00'), localToUtcMs(addDays(day.date, 1))), 0);
    // A shift crossing midnight is one workday split over two dates: it always stays for review. A same-date night
    // day uses the reviewed night threshold when one is configured.
    if (day.overnight) mark('NIGHT', day.date);
    else if (night >= 120 * MINUTE) { if (rule?.night != null) nightDays.add(day.date); else mark('NIGHT', day.date); }
    if (rule && day.verified.length && !rule.limits.has(day.date)) mark('DAILY_LIMIT', day.date);
  }
  const prepared = days.map((d) => ({ ...d, pieces: rule ? d.verified.flatMap((p) => specialPieces(p, rule.windows)) : d.verified }));
  for (const day of prepared) if (day.pieces.some((p) => p.kind)) mark('SPECIAL', day.date);
  const blocked = [...reasons].some((r) => BLOCKING.includes(r));
  const quota = { remaining: rule?.weekly ?? 0 };
  for (const day of prepared) {
    const totals = emptyLegal();
    const perRecord = new Map();
    const add = (p, category, ms) => {
      if (!ms) return;
      totals[category] += ms;
      if (!p.recordId) return;
      if (!perRecord.has(p.recordId)) perRecord.set(p.recordId, emptyLegal());
      perRecord.get(p.recordId)[category] += ms;
    };
    if (blocked) for (const p of day.pieces) add(p, 'unresolved', p.end - p.start);
    else if (day.pieces.length) classifyDay(day.pieces, Math.min(rule.limits.get(day.date), nightDays.has(day.date) ? rule.night : Infinity), add, quota);
    result.set(day.date, totals);
    records.set(day.date, perRecord);
  }
  return { days: result, records, reasons: [...reasons], affected: Object.fromEntries(affected), arrangement_issue: issue };
}