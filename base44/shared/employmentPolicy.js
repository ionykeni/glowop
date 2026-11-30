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
    // Documented monthly overtime hours the fixed component covers. Optional, never defaulted (empty = not documented).
    const covered = a.global_overtime_covered_hours;
    if (covered != null && covered !== '') {
      if (!Number.isFinite(covered) || covered <= 0 || covered > 400) return fail('מספר השעות הנוספות שהרכיב הגלובלי מכסה אינו תקין');
      out.global_overtime_covered_hours = covered;
    }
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
  const extra = validatePayRules(a, out);
  if (extra.error) return extra;
  Object.assign(out, extra.value);
  const needsReference = out.legal_framework === 'IL_SECTOR_AGREEMENT_OR_EXTENSION_ORDER' || out.overtime_review_status === 'DOCUMENTED_ARRANGEMENT_REVIEWED' || out.global_overtime_review_status === 'DOCUMENTED_AND_REVIEWED';
  if (needsReference && !out.review_reference) return fail('נדרשת הפניה למסמך או לבדיקה שאושרה');
  return { value: out };
}

// Optional fixed כוננות (Konan) allowance per confirmed on-call duty. Duties are designated by a manager on the
// attendance record; no time window or minimum minutes apply. Stored in night_shift_allowance (existing field).
function validateNight(a) {
  if (a.night_shift_allowance == null || a.night_shift_allowance === '') return { value: {} };
  if (!money(a.night_shift_allowance, 5000)) return fail('יש להזין תוספת כוננות תקינה בש״ח');
  return { value: { night_shift_allowance: a.night_shift_allowance } };
}

// Optional contractual / classification inputs. All are explicit manager entries; none is ever defaulted.
// • shabbat_supplement: fixed NIS per shift containing classified weekly-rest time (contractual, on top of statutory pay).
// • monthly_proration (MONTHLY only): FULL_MONTH (default), CALENDAR_DAYS, or HOURS_WORKED (hours ÷ divisor × salary).
// • Classification thresholds in hours, used once for every week of the arrangement (see payrollHoursRules.js).
export const PRORATION = ['FULL_MONTH', 'CALENDAR_DAYS', 'HOURS_WORKED'];
const HOUR_FIELDS = { daily_regular_hours: [1, 10], rest_eve_regular_hours: [0, 10], night_regular_hours: [1, 10], weekly_regular_hours: [1, 42], weekly_rest_hours: [36, 72] };
function validatePayRules(a, out) {
  const value = {};
  if (a.shabbat_supplement != null && a.shabbat_supplement !== '') {
    if (!money(a.shabbat_supplement, 5000)) return fail('יש להזין תוספת שבת תקינה בש״ח');
    value.shabbat_supplement = a.shabbat_supplement;
  }
  if (a.monthly_proration != null && a.monthly_proration !== '') {
    if (a.compensation_type !== 'MONTHLY' || !PRORATION.includes(a.monthly_proration)) return fail('שיטת חלקיות השכר החודשי אינה תקינה');
    if (a.monthly_proration === 'HOURS_WORKED' && !out.monthly_hours_divisor) return fail('חלקיות לפי שעות עבודה מחייבת מחלק שעות חודשי');
    value.monthly_proration = a.monthly_proration;
  }
  for (const [k, [min, max]] of Object.entries(HOUR_FIELDS)) {
    const v = a[k];
    if (v == null || v === '') continue;
    if (!Number.isFinite(v) || v < min || v > max || Math.abs(Math.round(v * 60) - v * 60) > 1e-6) return fail('אחת מהגדרות סיווג השעות אינה תקינה');
    value[k] = v;
  }
  if (a.weekly_rest_start != null && a.weekly_rest_start !== '') {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.weekly_rest_start)) return fail('שעת תחילת המנוחה השבועית אינה תקינה');
    value.weekly_rest_start = a.weekly_rest_start;
  }
  if (value.weekly_rest_start && value.weekly_rest_hours) {
    const [h, m] = value.weekly_rest_start.split(':').map(Number);
    if (h * 60 + m + value.weekly_rest_hours * 60 < 48 * 60) return fail('חלון המנוחה השבועית חייב לכלול את כל יום המנוחה');
  }
  return { value };
}

export const configStatus = (a) => (!a.weekly_rest_day || [a.holiday_calendar, a.legal_framework, a.overtime_review_status, a.global_overtime_review_status]
  .includes('REQUIRES_REVIEW')) ? 'REQUIRES_REVIEW' : 'COMPLETE';
const covers = (a, date) => a.effective_from <= date && (!a.effective_through || a.effective_through >= date);
// Effective-period changes (update / correct / cancel) are planned in employmentReconcile.js.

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