// Pure validation and effective-period planning for EmploymentArrangement (no I/O).
// Compensation type describes how wages are paid; it never decides overtime eligibility.
import { addDays } from './workScheduleReport.js';
import { validDate } from './payrollHoursCalendar.js';

export const COMPENSATION_TYPES = ['HOURLY', 'DAILY', 'MONTHLY', 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT'];
export const REST_DAYS = ['SATURDAY', 'FRIDAY', 'SUNDAY'];
export const HOLIDAY_CALENDARS = ['ISRAEL_JEWISH', 'ISRAEL_MUSLIM', 'ISRAEL_CHRISTIAN', 'ISRAEL_DRUZE', 'REQUIRES_REVIEW'];
export const LEGAL_FRAMEWORKS = ['IL_HOURS_OF_WORK_AND_REST_LAW', 'IL_SECTOR_AGREEMENT_OR_EXTENSION_ORDER', 'REQUIRES_REVIEW'];
export const OVERTIME_REVIEW = ['REQUIRES_REVIEW', 'STATUTORY_RULES_APPLY', 'DOCUMENTED_ARRANGEMENT_REVIEWED'];
export const GLOBAL_REVIEW = ['REQUIRES_REVIEW', 'DOCUMENTED_AND_REVIEWED'];
export const isWorkerId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v);

const MONEY_MAX = { hourly_wage: 1000, daily_wage: 10000, monthly_salary: 200000, global_overtime_amount: 100000 };
const WAGE_FIELDS = { HOURLY: ['hourly_wage'], DAILY: ['daily_wage'], MONTHLY: ['monthly_salary'],
  MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT: ['monthly_salary', 'global_overtime_amount'] };
const money = (v, max) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max && Math.abs(Math.round(v * 100) - v * 100) < 1e-6;
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const fail = (error, status = 400) => ({ error, status });

export function validateArrangement(input) {
  const a = input || {};
  if (!isWorkerId(a.worker_profile_id)) return fail('עובד לא תקין');
  if (!validDate(a.effective_from)) return fail('יש לבחור תאריך תחילת תוקף');
  if (a.effective_through && (!validDate(a.effective_through) || a.effective_through < a.effective_from)) return fail('תאריך סיום התוקף אינו תקין');
  if (!COMPENSATION_TYPES.includes(a.compensation_type)) return fail('יש לבחור סוג שכר');
  const out = { worker_profile_id: a.worker_profile_id, effective_from: a.effective_from,
    ...(a.effective_through ? { effective_through: a.effective_through } : {}), compensation_type: a.compensation_type };
  for (const field of WAGE_FIELDS[a.compensation_type]) {
    if (!money(a[field], MONEY_MAX[field])) return fail('יש להזין סכום תקין בש״ח (עד שתי ספרות אחרי הנקודה)');
    out[field] = a[field];
  }
  if (a.compensation_type === 'DAILY') out.daily_work_definition = text(a.daily_work_definition, 300);
  if (a.compensation_type === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT') {
    out.global_overtime_review_status = GLOBAL_REVIEW.includes(a.global_overtime_review_status) ? a.global_overtime_review_status : 'REQUIRES_REVIEW';
  }
  // Advanced legal settings are optional in the simplified form. Anything left empty is stored as an explicit
  // "requires review" (never a guessed default), and the arrangement stays flagged until it is reviewed.
  const pick = (v, allowed) => (v == null || v === '' ? undefined : allowed.includes(v) ? v : null);
  const workweek = pick(a.workweek_days, [5, 6]), restDay = pick(a.weekly_rest_day, REST_DAYS);
  const holiday = pick(a.holiday_calendar, HOLIDAY_CALENDARS), legal = pick(a.legal_framework, LEGAL_FRAMEWORKS), overtime = pick(a.overtime_review_status, OVERTIME_REVIEW);
  if ([workweek, restDay, holiday, legal, overtime].includes(null)) return fail('אחת מההגדרות המתקדמות אינה תקינה');
  Object.assign(out, { ...(workweek ? { workweek_days: workweek } : {}), ...(restDay ? { weekly_rest_day: restDay } : {}),
    holiday_calendar: holiday || 'REQUIRES_REVIEW', legal_framework: legal || 'REQUIRES_REVIEW', overtime_review_status: overtime || 'REQUIRES_REVIEW',
    review_reference: text(a.review_reference, 500), notes: text(a.notes, 1000) });
  if (a.monthly_hours_divisor != null && a.monthly_hours_divisor !== '') {
    if (!a.compensation_type.startsWith('MONTHLY') || !Number.isFinite(a.monthly_hours_divisor) || a.monthly_hours_divisor < 1 || a.monthly_hours_divisor > 400) return fail('מחלק השעות החודשי אינו תקין');
    out.monthly_hours_divisor = a.monthly_hours_divisor;
  }
  const night = validateNight(a);
  if (night.error) return night;
  Object.assign(out, night.value);
  const needsReference = out.legal_framework === 'IL_SECTOR_AGREEMENT_OR_EXTENSION_ORDER' || out.night_rule_review_status === 'DOCUMENTED_AND_REVIEWED'
    || out.overtime_review_status === 'DOCUMENTED_ARRANGEMENT_REVIEWED' || out.global_overtime_review_status === 'DOCUMENTED_AND_REVIEWED';
  if (needsReference && !out.review_reference) return fail('נדרשת הפניה למסמך או לבדיקה שאושרה');
  return { value: out };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// Optional contractual night-shift allowance: a fixed NIS amount per qualifying shift. Nothing is counted
// unless the qualification window and minimum minutes are configured AND marked as documented and reviewed.
function validateNight(a) {
  if (a.night_shift_allowance == null || a.night_shift_allowance === '') return { value: {} };
  if (!money(a.night_shift_allowance, 5000)) return fail('יש להזין תוספת לילה תקינה בש״ח');
  const value = { night_shift_allowance: a.night_shift_allowance, night_rule_review_status: GLOBAL_REVIEW.includes(a.night_rule_review_status) ? a.night_rule_review_status : 'REQUIRES_REVIEW' };
  const hasWindow = a.night_rule_start || a.night_rule_end || a.night_rule_min_minutes;
  if (hasWindow) {
    if (!HHMM.test(a.night_rule_start || '') || !HHMM.test(a.night_rule_end || '') || a.night_rule_start === a.night_rule_end) return fail('יש להזין חלון שעות לילה תקין (HH:mm)');
    if (!Number.isInteger(a.night_rule_min_minutes) || a.night_rule_min_minutes < 1 || a.night_rule_min_minutes > 720) return fail('יש להזין מינימום דקות בחלון הלילה (1–720)');
    Object.assign(value, { night_rule_start: a.night_rule_start, night_rule_end: a.night_rule_end, night_rule_min_minutes: a.night_rule_min_minutes });
  } else if (value.night_rule_review_status === 'DOCUMENTED_AND_REVIEWED') return fail('לא ניתן לסמן כלל לילה כנבדק בלי חלון שעות ומינימום דקות');
  return { value };
}

export const configStatus = (a) => (!a.weekly_rest_day || [a.holiday_calendar, a.legal_framework, a.overtime_review_status, a.global_overtime_review_status,
  a.night_shift_allowance ? a.night_rule_review_status : null].includes('REQUIRES_REVIEW')) ? 'REQUIRES_REVIEW' : 'COMPLETE';
const covers = (a, date) => a.effective_from <= date && (!a.effective_through || a.effective_through >= date);
const latestOf = (rows) => [...rows].sort((x, y) => y.effective_from.localeCompare(x.effective_from))[0] || null;

// New arrangements only append history: they must start after the latest one, which is closed the day before.
export function planNewArrangement({ existing, input, today, confirmRetroactive }) {
  const active = existing.filter((a) => a.status !== 'VOIDED');
  const latest = latestOf(active);
  if (latest && input.effective_from <= latest.effective_from) return fail(`תאריך התחילה חייב להיות אחרי תחילת ההסדר האחרון (${latest.effective_from}). היסטוריה קיימת אינה נדרסת.`, 409);
  const overlapping = active.filter((a) => !a.effective_through || a.effective_through >= input.effective_from);
  if (overlapping.some((a) => a.id !== latest.id)) return fail('נמצאו הסדרים חופפים קיימים. יש לפנות לבדיקה לפני שמירה.', 409);
  if (input.effective_from < `${today.slice(0, 7)}-01` && confirmRetroactive !== true) {
    return { ...fail('תאריך התחילה קודם לחודש הנוכחי. יש לאשר במפורש שינוי רטרואקטיבי.', 409), code: 'RETROACTIVE_CONFIRMATION_REQUIRED' };
  }
  const close = overlapping.length ? { id: latest.id, effective_through: addDays(input.effective_from, -1), previous_through: latest.effective_through || null } : null;
  return { close };
}

// Only the latest, not-yet-effective arrangement can be voided; the previous period end is restored.
export function planVoid({ existing, target, today }) {
  const active = existing.filter((a) => a.status !== 'VOIDED');
  if (!target || target.status === 'VOIDED') return fail('ההסדר לא נמצא או כבר בוטל', 404);
  if (latestOf(active)?.id !== target.id || target.effective_from <= today) return fail('ניתן לבטל רק את ההסדר האחרון לפני שנכנס לתוקף', 409);
  const previous = active.find((a) => a.id === target.replaced_arrangement_id);
  return { restore: previous ? { id: previous.id, effective_through: target.replaced_previous_through || null } : null };
}

// Non-sensitive current view for the employee list (no wage amounts).
export function summarizeCurrent(rows, today) {
  const byWorker = new Map();
  for (const a of rows.filter((r) => r.status !== 'VOIDED')) {
    if (!byWorker.has(a.worker_profile_id)) byWorker.set(a.worker_profile_id, []);
    byWorker.get(a.worker_profile_id).push(a);
  }
  return [...byWorker].map(([workerId, list]) => {
    const current = list.find((a) => covers(a, today));
    const upcoming = list.filter((a) => a.effective_from > today).sort((x, y) => x.effective_from.localeCompare(y.effective_from))[0];
    const shown = current || upcoming;
    return { worker_profile_id: workerId, compensation_type: shown?.compensation_type || null,
      config_status: current ? configStatus(current) : (upcoming ? 'UPCOMING' : 'MISSING'), effective_from: shown?.effective_from || null };
  });
}

// Report view for a payroll month: compensation types and coverage only, never wage amounts.
export function employmentForMonth(rows, range) {
  const last = addDays(range.next, -1);
  const byWorker = new Map();
  for (const a of rows) {
    if (a.status === 'VOIDED' || a.effective_from > last || (a.effective_through && a.effective_through < range.first)) continue;
    if (!byWorker.has(a.worker_profile_id)) byWorker.set(a.worker_profile_id, []);
    byWorker.get(a.worker_profile_id).push(a);
  }
  const out = new Map();
  for (const [workerId, list] of byWorker) {
    list.sort((x, y) => x.effective_from.localeCompare(y.effective_from));
    let cursor = range.first, gap = false;
    for (const a of list) {
      if (a.effective_from > cursor) gap = true;
      const end = a.effective_through ? addDays(a.effective_through, 1) : '9999-12-31';
      if (end > cursor) cursor = end;
    }
    if (cursor <= last) gap = true;
    const types = [...new Set(list.map((a) => a.compensation_type))];
    const status = gap ? 'PARTIAL' : list.some((a) => (a.config_status || configStatus(a)) === 'REQUIRES_REVIEW') ? 'REQUIRES_REVIEW' : 'COMPLETE';
    out.set(workerId, { compensation_types: types, status });
  }
  return out;
}