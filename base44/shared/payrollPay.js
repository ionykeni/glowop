// Confidential payroll PREPARATION (not a payslip): verified hours × the worker's effective-dated arrangement.
// No tax, pension, deductions or rounding; money keeps full precision. Anything not supported by a configured,
// reviewed input is left uncomputed and flagged — results are never marked final while anything is open.
// Every line also carries `math`: the same amounts written the way the payroll workbook writes them
// (e.g. 19 × 550, 151 × 51, 5.9 × 51 × 1.25, 15.3 × 51 × 0.5) so a manager can check each multiplication.
import { addDays, localDateOf } from './workScheduleReport.js';
import { konanDuties } from './payrollKonan.js';
import { configStatus, employmentForMonth } from './employmentPolicy.js';
import { emptyLegal } from './payrollHoursLegal.js';
import { REST_WEEKDAY, ruleGaps } from './payrollHoursRules.js';

const HOUR = 3_600_000;
const RATES = { regular: 1, overtime125: 1.25, overtime150: 1.5, weekly_rest: 1.5, weekly_rest_ot175: 1.75, weekly_rest_ot200: 2 };
const OVERTIME = ['overtime125', 'overtime150'], REST = ['weekly_rest', 'weekly_rest_ot175', 'weekly_rest_ot200'];
// Shahaf-style split: ordinary hours at the base rate, overtime tiers at their full multiplier, and the weekly-rest
// increment (+50%) only on hours whose base is already inside the ordinary hours — the same money, never paid twice.
const ORDINARY = ['regular', 'weekly_rest', 'holiday', 'unresolved'];
const FULL_TIERS = [['overtime125', 1.25], ['overtime150', 1.5], ['weekly_rest_ot175', 1.75], ['weekly_rest_ot200', 2]];
const covers = (a, d) => a.effective_from <= d && (!a.effective_through || a.effective_through >= d);
const hrs = (ms) => ms / HOUR;
const sum = (o, keys) => keys.reduce((n, k) => n + o[k], 0);
const ALL = Object.keys(emptyLegal());
const weekday = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const daysIn = (range) => Math.round((Date.parse(range.next) - Date.parse(range.first)) / 86_400_000);

// Hour-based pay (hourly wage, or a monthly salary paid by hours worked): every verified hour earns the base rate
// once; classified overtime and weekly-rest hours add only their increment. Unclassified hours keep the base rate
// but their premium (if any) is unknown and listed as unpriced.
function priceHours(l, rate, math, ordinaryCode, extra = {}) {
  const ms = l.ms, all = sum(ms, ALL);
  l.base_rate = rate; l.base_hours_ms = all; l.base_pay = hrs(all) * rate;
  for (const [key, factor] of Object.entries(RATES)) if (ms[key] && factor > 1) {
    const amount = hrs(ms[key]) * rate * (factor - 1);
    l.premium_pay += amount;
    l.premium_components.push({ key, ms: ms[key], rate, factor: factor - 1, amount });
  }
  const ordinary = sum(ms, ORDINARY);
  if (ordinary) math.push({ code: ordinaryCode, qty: hrs(ordinary), rate, amount: hrs(ordinary) * rate, ...extra });
  for (const [key, factor] of FULL_TIERS) if (ms[key]) math.push({ code: key, qty: hrs(ms[key]), rate, factor, amount: hrs(ms[key]) * rate * factor });
  if (ms.weekly_rest) math.push({ code: 'REST_PREMIUM', qty: hrs(ms.weekly_rest), rate, factor: 0.5, amount: hrs(ms.weekly_rest) * rate * 0.5 });
}

function priceLine(l, a, range, flags) {
  const ms = l.ms, type = a.compensation_type, math = [];
  l.base_pay = null; l.premium_pay = 0; l.global_overtime_pay = null; l.premium_components = []; l.unpriced = []; l.math = math;
  const miss = (code, time = null) => { flags.add(code); l.unpriced.push({ code, ms: time }); };
  const unknown = ms.holiday + ms.unresolved;
  if (type === 'HOURLY') {
    priceHours(l, a.hourly_wage, math, 'ORDINARY_HOURS');
    if (unknown) miss('PREMIUM_UNKNOWN', unknown);
  } else if (type === 'DAILY') {
    // One daily wage per date on which a verified session starts (see preparePay). The written definition of a
    // work day is evidence for the reviewer; without it the count is still shown but stays flagged.
    l.base_rate = a.daily_wage;
    l.base_pay = l.days * a.daily_wage;
    if (l.days) math.push({ code: 'DAYS', qty: l.days, rate: a.daily_wage, amount: l.base_pay });
    if (l.days && !String(a.daily_work_definition || '').trim()) flags.add('DAILY_DEFINITION');
    // Statutory overtime / weekly-rest entitlements of a daily-paid worker need a reviewed hourly equivalent.
    const extra = sum(ms, [...OVERTIME, ...REST]) + unknown;
    if (extra) miss('DAILY_OVERTIME', extra);
  } else {
    const method = a.monthly_proration || 'FULL_MONTH', last = addDays(range.next, -1);
    const full = a.effective_from <= range.first && (!a.effective_through || a.effective_through >= last);
    const rate = a.monthly_hours_divisor ? a.monthly_salary / a.monthly_hours_divisor : null;
    if (method === 'HOURS_WORKED' && type === 'MONTHLY' && !rate) { miss('MONTHLY_DIVISOR', sum(ms, ALL)); return; }
    if (method === 'HOURS_WORKED' && type === 'MONTHLY') {
      // Contractual proration by verified hours: hours ÷ divisor × monthly salary (validated to have a divisor).
      priceHours(l, rate, math, 'MONTHLY_HOURS', { divisor: a.monthly_hours_divisor, salary: a.monthly_salary });
      if (unknown) miss('PREMIUM_UNKNOWN', unknown);
      return;
    }
    if (full) { l.base_pay = a.monthly_salary; flags.add('MONTHLY_COMPLETENESS'); math.push({ code: 'MONTHLY_BASE', amount: a.monthly_salary }); }
    else if (method === 'CALENDAR_DAYS' && type === 'MONTHLY') {
      const from = a.effective_from > range.first ? a.effective_from : range.first, to = a.effective_through && a.effective_through < last ? a.effective_through : last;
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1, total = daysIn(range);
      l.base_pay = a.monthly_salary * days / total; flags.add('MONTHLY_COMPLETENESS');
      math.push({ code: 'MONTHLY_DAYS', qty: days, of: total, salary: a.monthly_salary, amount: l.base_pay });
    } else miss('MONTHLY_PRORATION');
    if (type === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT') reconcileGlobal(l, a, full, miss, flags);
    else if (sum(ms, OVERTIME)) {
      // A monthly salary covers ordinary hours only, so qualifying overtime is paid at its full multiplier.
      if (!rate) miss('MONTHLY_DIVISOR', sum(ms, OVERTIME));
      else for (const k of OVERTIME) if (ms[k]) {
        const amount = hrs(ms[k]) * rate * RATES[k];
        l.premium_pay += amount;
        l.premium_components.push({ key: k, ms: ms[k], rate, factor: RATES[k], amount });
        math.push({ code: k, qty: hrs(ms[k]), rate, factor: RATES[k], amount });
      }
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
  if (full && reviewed) { l.global_overtime_pay = a.global_overtime_amount; l.math.push({ code: 'GLOBAL_COMPONENT', amount: a.global_overtime_amount }); }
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
    l.math.push({ code: 'GLOBAL_DIFFERENCE', value, component: a.global_overtime_amount, amount: difference });
  } else if (difference) miss('GLOBAL_DIFFERENCE');
}

// Verified sessions keyed once: Israel-local start date, whether classified weekly-rest time is inside it, and
// whether unclassified time falls on the rest day or its eve (a possible, unconfirmed rest shift).
function verifiedSessions(worker, range) {
  const map = new Map();
  for (const day of worker.days) for (const r of day.rows) {
    if (r.kind !== 'verified' || !r.start_at || !(r.counted_ms > 0)) continue;
    const s = map.get(r.id) || { date: localDateOf(Date.parse(r.start_at)), rest: false, unresolvedDays: [] };
    if (r.legal && sum(r.legal, REST) > 0) s.rest = true;
    if (r.legal?.unresolved > 0) s.unresolvedDays.push(day.date);
    map.set(r.id, s);
  }
  return [...map.values()].filter((s) => s.date >= range.first && s.date < range.next);
}

export function preparePay(worker, arrangements, range, team, now) {
  const list = arrangements.filter((a) => a.status !== 'VOIDED' && a.worker_profile_id === worker.id);
  const flags = new Set(), lines = new Map();
  if (now && localDateOf(now.getTime()) < range.next) flags.add('MONTH_OPEN');
  const lineFor = (a) => {
    if (!lines.has(a.id)) lines.set(a.id, { arrangement_id: a.id, compensation_type: a.compensation_type, effective_from: a.effective_from,
      effective_through: a.effective_through || null, ms: emptyLegal(), days: 0, night_shifts: null, night_allowance: null,
      shabbat_shifts: 0, shabbat_unconfirmed: 0, shabbat_allowance: null, a });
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
  // several sessions on one date are one day). Weekly-rest shifts: one per such date whose session contains
  // classified weekly-rest time. Both counted under the arrangement in effect on that start date.
  const sessions = verifiedSessions(worker, range);
  const shiftDates = new Set(sessions.map((s) => s.date)), restDates = new Set(), maybeRest = new Set();
  for (const s of sessions) {
    const a = list.find((x) => covers(x, s.date));
    const restDay = REST_WEEKDAY[a?.weekly_rest_day || 'SATURDAY'];
    if (s.rest) restDates.add(s.date);
    else if (s.unresolvedDays.some((d) => [restDay, (restDay + 6) % 7].includes(weekday(d)))) maybeRest.add(s.date);
  }
  for (const date of shiftDates) { const a = list.find((x) => covers(x, date)); if (a) lineFor(a).days += 1; }
  for (const date of restDates) { const a = list.find((x) => covers(x, date)); if (a) lineFor(a).shabbat_shifts += 1; }
  for (const date of maybeRest) { const a = list.find((x) => covers(x, date)); if (a && !restDates.has(date)) lineFor(a).shabbat_unconfirmed += 1; }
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
    const a = l.a;
    if (configStatus(a) === 'REQUIRES_REVIEW') flags.add('ARRANGEMENT_REVIEW');
    priceLine(l, a, range, flags);
    if (a.night_shift_allowance) {
      l.night_shifts ||= 0; l.night_rate = a.night_shift_allowance; l.night_allowance = l.night_shifts * a.night_shift_allowance;
      if (l.night_shifts) l.math.push({ code: 'KONAN', qty: l.night_shifts, rate: a.night_shift_allowance, amount: l.night_allowance });
    }
    // Contractual weekly-rest supplement per qualifying shift. Added on top of — never instead of — the statutory
    // weekly-rest classification; shifts whose rest time is not yet classified are shown as unconfirmed, not paid.
    if (a.shabbat_supplement) {
      l.shabbat_rate = a.shabbat_supplement; l.shabbat_allowance = l.shabbat_shifts * a.shabbat_supplement;
      if (l.shabbat_shifts) l.math.push({ code: 'SHABBAT', qty: l.shabbat_shifts, rate: a.shabbat_supplement, amount: l.shabbat_allowance });
      if (l.shabbat_unconfirmed) flags.add('SHABBAT_UNCONFIRMED');
    }
    const gaps = ruleGaps(a);
    if (l.ms.unresolved && gaps.length) { l.rule_gaps = gaps; flags.add('RULE_SETTINGS'); }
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
  const calculated = total('base_pay') + total('premium_pay') + total('night_allowance') + total('global_overtime_pay') + total('shabbat_allowance');
  return { worker_profile_id: worker.id, full_name: worker.full_name, team, lines: out, hours: worker.hours, legal: worker.legal,
    daily_shifts: total('days'), night_shifts: out.some((l) => l.night_shifts != null) ? total('night_shifts') : null, night_allowance: total('night_allowance'),
    shabbat_shifts: total('shabbat_shifts'), shabbat_unconfirmed: total('shabbat_unconfirmed'), shabbat_allowance: total('shabbat_allowance'),
    base_pay: out.some((l) => l.base_pay != null) ? total('base_pay') : null, global_overtime_pay: total('global_overtime_pay'),
    global_component: out.some((l) => l.global_component != null) ? total('global_component') : null, contract_total: out.some((l) => l.contract_total != null) ? total('contract_total') : null,
    global_checks: out.filter((l) => l.global_check).map((l) => l.global_check), premium_pay: total('premium_pay'), calculated_pay: calculated, total_pay: complete ? calculated : null,
    math: out.flatMap((l) => l.math.map((m) => ({ ...m, effective_from: l.effective_from }))),
    rule_gaps: [...new Set(out.flatMap((l) => l.rule_gaps || []))],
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