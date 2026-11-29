// Confidential payroll PREPARATION (not a payslip): verified hours × the worker's effective-dated arrangement.
// No tax, pension, deductions or rounding; money keeps full precision. Anything not supported by a configured,
// reviewed input is left uncomputed and flagged — results are never marked final.
import { addDays, localDateOf, localToUtcMs } from './workScheduleReport.js';
import { configStatus, employmentForMonth } from './employmentPolicy.js';
import { emptyLegal } from './payrollHoursLegal.js';

const HOUR = 3_600_000, MIN = 60_000;
const RATES = { regular: 1, overtime125: 1.25, overtime150: 1.5, weekly_rest: 1.5, weekly_rest_ot175: 1.75, weekly_rest_ot200: 2 };
const OVERTIME = ['overtime125', 'overtime150'], REST = ['weekly_rest', 'weekly_rest_ot175', 'weekly_rest_ot200'];
const covers = (a, d) => a.effective_from <= d && (!a.effective_through || a.effective_through >= d);
const hrs = (ms) => ms / HOUR;
const sum = (o, keys) => keys.reduce((n, k) => n + o[k], 0);

function nightMinutes(startMs, endMs, a) {
  let total = 0;
  for (let d = addDays(localDateOf(startMs), -1); d <= localDateOf(endMs); d = addDays(d, 1)) {
    const ws = localToUtcMs(d, a.night_rule_start);
    const we = localToUtcMs(a.night_rule_end <= a.night_rule_start ? addDays(d, 1) : d, a.night_rule_end);
    total += Math.max(0, Math.min(endMs, we) - Math.max(startMs, ws));
  }
  return total / MIN;
}
const nightRuleReady = (a) => a.night_rule_review_status === 'DOCUMENTED_AND_REVIEWED' && a.night_rule_start && a.night_rule_end && a.night_rule_min_minutes > 0;

function priceLine(l, a, range, flags) {
  const ms = l.ms, type = a.compensation_type;
  l.base_pay = null; l.premium_pay = 0;
  if (type === 'HOURLY') {
    const r = a.hourly_wage, unpriced = ms.holiday + ms.unresolved;
    l.base_pay = (sum(ms, Object.keys(RATES)) + unpriced) / HOUR * r;
    l.premium_pay = Object.entries(RATES).reduce((n, [k, m]) => n + hrs(ms[k]) * r * (m - 1), 0);
    if (unpriced) flags.add('PREMIUM_UNKNOWN');
  } else if (type === 'DAILY') {
    l.base_pay = l.days * a.daily_wage;
    if (sum(ms, [...OVERTIME, ...REST, 'holiday'])) flags.add('DAILY_OVERTIME');
    if (!a.daily_work_definition) flags.add('DAILY_DEFINITION');
  } else {
    const full = a.effective_from <= range.first && (!a.effective_through || a.effective_through >= addDays(range.next, -1));
    if (full) l.base_pay = a.monthly_salary + (type === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT' ? a.global_overtime_amount : 0);
    else flags.add('MONTHLY_PRORATION');
    if (type === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT') { if (sum(ms, [...OVERTIME, ...REST])) flags.add('GLOBAL_OVERTIME'); }
    else if (sum(ms, OVERTIME)) {
      if (a.monthly_hours_divisor) l.premium_pay = OVERTIME.reduce((n, k) => n + hrs(ms[k]) * (a.monthly_salary / a.monthly_hours_divisor) * RATES[k], 0);
      else flags.add('MONTHLY_DIVISOR');
    }
    if (type === 'MONTHLY' && sum(ms, REST)) flags.add('MONTHLY_REST');
    if (ms.holiday || ms.unresolved) flags.add('PREMIUM_UNKNOWN');
  }
}

export function preparePay(worker, arrangements, range, team) {
  const list = arrangements.filter((a) => a.status !== 'VOIDED' && a.worker_profile_id === worker.id);
  const flags = new Set(), lines = new Map();
  const lineFor = (a) => {
    if (!lines.has(a.id)) lines.set(a.id, { arrangement_id: a.id, compensation_type: a.compensation_type, effective_from: a.effective_from,
      effective_through: a.effective_through || null, ms: emptyLegal(), days: 0, night_shifts: null, night_allowance: null, a });
    return lines.get(a.id);
  };
  // Every arrangement in effect during the month gets a line, even without attendance (e.g. a monthly salary).
  for (const a of list) if (a.effective_from < range.next && (!a.effective_through || a.effective_through >= range.first)) lineFor(a);
  for (const day of worker.days) {
    const a = list.find((x) => covers(x, day.date));
    if (!a) { if (day.hours.verified) flags.add('NO_ARRANGEMENT'); continue; }
    const l = lineFor(a);
    for (const k of Object.keys(l.ms)) l.ms[k] += day.legal?.[k] || 0;
    if (day.hours.verified > 0) l.days += 1;
  }
  // Night allowance: each verified session counted once, on its start date, only under a reviewed rule.
  const sessions = new Map();
  for (const day of worker.days) for (const r of day.rows) if (r.kind === 'verified' && r.start_at && r.end_at) sessions.set(r.id, r);
  for (const a of list.filter((x) => x.night_shift_allowance)) {
    if (!nightRuleReady(a)) { flags.add('NIGHT_RULE'); continue; }
    for (const r of sessions.values()) {
      const start = Date.parse(r.start_at), date = localDateOf(start);
      if (!covers(a, date) || date < range.first || date >= range.next) continue;
      const l = lineFor(a);
      l.night_shifts = (l.night_shifts || 0) + (nightMinutes(start, Date.parse(r.end_at), a) >= a.night_rule_min_minutes ? 1 : 0);
    }
  }
  for (const l of lines.values()) {
    if (configStatus(l.a) === 'REQUIRES_REVIEW') flags.add('ARRANGEMENT_REVIEW');
    if (l.a.night_shift_allowance && nightRuleReady(l.a)) { l.night_shifts ||= 0; l.night_allowance = l.night_shifts * l.a.night_shift_allowance; }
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
  return { worker_profile_id: worker.id, full_name: worker.full_name, team, lines: out, hours: worker.hours, legal: worker.legal,
    daily_shifts: total('days'), night_shifts: out.some((l) => l.night_shifts != null) ? total('night_shifts') : null, night_allowance: total('night_allowance'),
    base_pay: total('base_pay'), premium_pay: total('premium_pay'), total_pay: total('base_pay') + total('premium_pay') + total('night_allowance'),
    complete: computed && flags.size === 0, flags: [...flags] };
}

export function teamSubtotals(rows) {
  const teams = new Map();
  for (const r of rows) {
    const t = teams.get(r.team) || { team: r.team, workers: 0, verified: 0, base_pay: 0, premium_pay: 0, night_allowance: 0, total_pay: 0, complete: true };
    t.workers += 1; t.verified += r.hours.verified;
    for (const k of ['base_pay', 'premium_pay', 'night_allowance', 'total_pay']) t[k] += r[k];
    t.complete &&= r.complete;
    teams.set(r.team, t);
  }
  return [...teams.values()];
}