// Confidential payroll PREPARATION (not a payslip): verified hours × the worker's effective-dated arrangement.
// No tax, pension, deductions or rounding; money keeps full precision. Anything not supported by a configured,
// reviewed input is left uncomputed and flagged — results are never marked final.
import { addDays, localDateOf } from './workScheduleReport.js';
import { konanDuties } from './payrollKonan.js';
import { configStatus, employmentForMonth } from './employmentPolicy.js';
import { emptyLegal } from './payrollHoursLegal.js';

const HOUR = 3_600_000;
const RATES = { regular: 1, overtime125: 1.25, overtime150: 1.5, weekly_rest: 1.5, weekly_rest_ot175: 1.75, weekly_rest_ot200: 2 };
const OVERTIME = ['overtime125', 'overtime150'], REST = ['weekly_rest', 'weekly_rest_ot175', 'weekly_rest_ot200'];
const covers = (a, d) => a.effective_from <= d && (!a.effective_through || a.effective_through >= d);
const hrs = (ms) => ms / HOUR;
const sum = (o, keys) => keys.reduce((n, k) => n + o[k], 0);

// Prices only what a configured input supports. Everything else is listed in l.unpriced (code + hours when
// relevant) and flagged — it is never folded into a base-rate estimate.
function priceLine(l, a, range, flags) {
  const ms = l.ms, type = a.compensation_type;
  l.base_pay = null; l.premium_pay = 0; l.global_overtime_pay = null; l.premium_components = []; l.unpriced = [];
  const premium = (key, factor, rate) => {
    if (!ms[key] || !factor) return;
    const amount = hrs(ms[key]) * rate * factor;
    l.premium_pay += amount;
    l.premium_components.push({ key, ms: ms[key], rate, factor, amount });
  };
  const miss = (code, time = null) => { flags.add(code); l.unpriced.push({ code, ms: time }); };
  const unknown = ms.holiday + ms.unresolved;
  if (type === 'HOURLY') {
    const r = a.hourly_wage;
    l.base_rate = r;
    l.base_hours_ms = sum(ms, Object.keys(RATES));
    l.base_pay = l.base_hours_ms / HOUR * r;
    for (const [key, factor] of Object.entries(RATES)) premium(key, factor - 1, r);
    if (unknown) miss('PREMIUM_UNKNOWN', unknown);
  } else if (type === 'DAILY') {
    l.base_rate = a.daily_wage;
    // A description is evidence for a reviewer, not an executable eligibility rule.
    if (l.days || sum(ms, Object.keys(ms))) miss('DAILY_DEFINITION');
    else l.base_pay = 0;
    const extra = sum(ms, [...OVERTIME, ...REST]) + unknown;
    if (extra) miss('DAILY_OVERTIME', extra);
  } else {
    const full = a.effective_from <= range.first && (!a.effective_through || a.effective_through >= addDays(range.next, -1));
    if (full) { l.base_pay = a.monthly_salary; flags.add('MONTHLY_COMPLETENESS'); }
    else miss('MONTHLY_PRORATION');
    if (type === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT') reconcileGlobal(l, a, full, miss, flags);
    else if (sum(ms, OVERTIME)) {
      if (a.monthly_hours_divisor) for (const k of OVERTIME) premium(k, RATES[k], a.monthly_salary / a.monthly_hours_divisor);
      else miss('MONTHLY_DIVISOR', sum(ms, OVERTIME));
    }
    if (type === 'MONTHLY' && sum(ms, REST)) miss('MONTHLY_REST', sum(ms, REST));
    if (unknown) miss('PREMIUM_UNKNOWN', unknown);
  }
}

// Global overtime: the fixed component is a contractual monthly payment (paid once, not per hour). It is compared
// with the value of the overtime actually worked; only a shortfall (actual value > component) is added as a
// difference. Coverage is never assumed: undocumented covered hours, hours beyond them and weekly-rest work are flagged.
function reconcileGlobal(l, a, full, miss, flags) {
  const ms = l.ms, ot = sum(ms, OVERTIME), rest = sum(ms, REST), reviewed = a.global_overtime_review_status === 'DOCUMENTED_AND_REVIEWED';
  l.global_component = a.global_overtime_amount;
  l.contract_total = a.monthly_salary + a.global_overtime_amount;
  if (full && reviewed) l.global_overtime_pay = a.global_overtime_amount;
  else if (full) miss('GLOBAL_COMPONENT_REVIEW');
  if (rest) miss('GLOBAL_REST', rest);
  if (!ot) return;
  const covered = a.global_overtime_covered_hours ?? null;
  if (covered == null) flags.add('GLOBAL_COVERAGE_MISSING');
  else if (hrs(ot) > covered) flags.add('GLOBAL_HOURS_EXCEEDED');
  if (!a.monthly_hours_divisor) { miss('MONTHLY_DIVISOR', ot); return; }
  const rate = a.monthly_salary / a.monthly_hours_divisor;
  const value = OVERTIME.reduce((n, k) => n + hrs(ms[k]) * rate * RATES[k], 0);
  const difference = Math.max(0, value - a.global_overtime_amount);
  l.global_check = { overtime_ms: ot, covered_hours: covered, hourly_rate: rate, actual_value: value, component: a.global_overtime_amount, difference };
  // The difference is only added when the component itself is reviewed and paid in full this month.
  if (difference && full && reviewed) {
    l.premium_pay += difference;
    l.premium_components.push({ key: 'global_difference', ms: ot, rate, factor: null, amount: difference });
  } else if (difference) miss('GLOBAL_DIFFERENCE');
}

export function preparePay(worker, arrangements, range, team, now) {
  const list = arrangements.filter((a) => a.status !== 'VOIDED' && a.worker_profile_id === worker.id);
  const flags = new Set(), lines = new Map();
  if (now && localDateOf(now.getTime()) < range.next) flags.add('MONTH_OPEN');
  const lineFor = (a) => {
    if (!lines.has(a.id)) lines.set(a.id, { arrangement_id: a.id, compensation_type: a.compensation_type, effective_from: a.effective_from,
      effective_through: a.effective_through || null, ms: emptyLegal(), days: 0, night_shifts: null, night_allowance: null, a });
    return lines.get(a.id);
  };
  // Every arrangement in effect during the month gets a line, even without attendance (e.g. a monthly salary).
  for (const a of list) if (a.effective_from < range.next && (!a.effective_through || a.effective_through >= range.first)) lineFor(a);
  let uncovered = 0;
  for (const day of worker.days) {
    const a = list.find((x) => covers(x, day.date));
    if (!a) { if (day.hours.verified) { flags.add('NO_ARRANGEMENT'); uncovered += day.hours.verified; } continue; }
    const l = lineFor(a);
    for (const k of Object.keys(l.ms)) l.ms[k] += day.legal?.[k] || 0;
  }
  // Daily shifts: one per local date on which a verified session STARTS (an overnight shift is one shift, not two;
  // several sessions on one date are one day). Counted under the arrangement in effect on that start date.
  const shiftDates = new Set();
  for (const day of worker.days) for (const r of day.rows) {
    if (r.kind !== 'verified' || !r.start_at || !(r.counted_ms > 0)) continue;
    const date = localDateOf(Date.parse(r.start_at));
    if (date >= range.first && date < range.next) shiftDates.add(date);
  }
  for (const date of shiftDates) { const a = list.find((x) => covers(x, date)); if (a) lineFor(a).days += 1; }
  // כוננות allowance: confirmed Konan duties × the fixed rate in effect on the duty's start date.
  // A fixed contractual supplement, separate from statutory night-work, overtime and weekly-rest classification.
  for (const date of konanDuties(worker, range).keys()) {
    const a = list.find((x) => covers(x, date));
    if (!a) continue;
    const l = lineFor(a);
    l.night_shifts = (l.night_shifts || 0) + 1;
    if (!a.night_shift_allowance) flags.add('KONAN_RATE');
  }
  for (const l of lines.values()) {
    if (configStatus(l.a) === 'REQUIRES_REVIEW') flags.add('ARRANGEMENT_REVIEW');
    if (l.a.night_shift_allowance) { l.night_shifts ||= 0; l.night_rate = l.a.night_shift_allowance; l.night_allowance = l.night_shifts * l.a.night_shift_allowance; }
    priceLine(l, l.a, range, flags);
    delete l.a;
  }
  if (worker.hours.active + worker.hours.unverified + worker.hours.pending || worker.pending_count) flags.add('NOT_VERIFIED');
  if (worker.legal.unresolved) flags.add('UNRESOLVED_HOURS');
  if (worker.review_weeks.length) flags.add('REVIEW_WEEKS');
  const coverage = employmentForMonth(list, range).get(worker.id)?.status;
  if (!coverage) flags.add('NO_ARRANGEMENT');
  if (coverage === 'PARTIAL') flags.add('COVERAGE_GAP');
  const out = [...lines.values()];
  const total = (k) => out.reduce((n, l) => n + (l[k] || 0), 0);
  const computed = out.length > 0 && out.every((l) => l.base_pay != null);
  const complete = computed && flags.size === 0;
  // calculated_pay = sum of the components that WERE priced (an estimate while anything is open).
  // total_pay is only ever set when nothing is unpriced, unresolved or flagged — otherwise null, never a partial sum.
  const calculated = total('base_pay') + total('premium_pay') + total('night_allowance') + total('global_overtime_pay');
  return { worker_profile_id: worker.id, full_name: worker.full_name, team, lines: out, hours: worker.hours, legal: worker.legal,
    daily_shifts: total('days'), night_shifts: out.some((l) => l.night_shifts != null) ? total('night_shifts') : null, night_allowance: total('night_allowance'),
    base_pay: out.some((l) => l.base_pay != null) ? total('base_pay') : null, global_overtime_pay: total('global_overtime_pay'),
    global_component: out.some((l) => l.global_component != null) ? total('global_component') : null, contract_total: out.some((l) => l.contract_total != null) ? total('contract_total') : null,
    global_checks: out.filter((l) => l.global_check).map((l) => l.global_check), premium_pay: total('premium_pay'), calculated_pay: calculated, total_pay: complete ? calculated : null,
    unpriced: [...out.flatMap((l) => l.unpriced), ...(uncovered ? [{ code: 'NO_ARRANGEMENT', ms: uncovered }] : [])], complete, flags: [...flags] };
}

export function teamSubtotals(rows) {
  const teams = new Map();
  for (const r of rows) {
    const t = teams.get(r.team) || { team: r.team, workers: 0, verified: 0, base_pay: 0, premium_pay: 0, night_allowance: 0, calculated_pay: 0, complete: true };
    t.workers += 1; t.verified += r.hours.verified;
    for (const k of ['base_pay', 'premium_pay', 'night_allowance', 'calculated_pay']) t[k] += r[k] ?? 0;
    t.complete &&= r.complete;
    teams.set(r.team, t);
  }
  return [...teams.values()].map((t) => ({ ...t, total_pay: t.complete ? t.calculated_pay : null }));
}