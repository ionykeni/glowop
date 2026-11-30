import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, localToUtcMs } from './workScheduleReport.js';
import { payrollRange } from './payrollHoursCalendar.js';
import { buildPayrollHoursReport } from './payrollHoursReport.js';
import { preparePay } from './payrollPay.js';
import { validateArrangement, configStatus } from './employmentPolicy.js';

// SIMULATED fixtures only. Wage values are test numbers, not production defaults.
const H = 3_600_000;
const W = '1234567890abcdef12345678';
const profile = { id: W, full_name: 'עובד בדיקה' };
const range = payrollRange('2026-11');
const now = Date.parse('2026-12-29T18:00:00Z');
const at = (date, time) => new Date(localToUtcMs(date, time)).toISOString();
const rec = (id, date, start, end, extra = {}) => ({ id, worker_profile_id: W, status: 'CLOSED', local_date: date,
  effective_start_at: at(date, start), effective_end_at: at(end <= start ? addDays(date, 1) : date, end), ...extra });
const reviewed = (limits, extra = {}) => ({ worker_profile_id: W, effective_from: '2026-11-01', effective_through: '2026-12-31', rule: 'IL_SECTION_16_SUN_SAT',
  inputs_verified: true, review_reference: 'fixture', weekly_regular_minutes: 2520, daily_limits: Object.entries(limits).map(([date, regular_minutes]) => ({ date, regular_minutes })), special_windows: [], ...extra });
const settled = { holiday_calendar: 'ISRAEL_JEWISH', legal_framework: 'IL_HOURS_OF_WORK_AND_REST_LAW', overtime_review_status: 'STATUTORY_RULES_APPLY', weekly_rest_day: 'SATURDAY' };
const emp = (id, extra) => ({ id, worker_profile_id: W, status: 'ACTIVE', effective_from: '2026-11-01', ...settled, ...extra });
const worker = (records, opts = {}) => buildPayrollHoursReport({ records, requests: [], arrangements: [], profiles: [profile], range, now, ...opts }).workers[0];
const pay = (w, rows) => preparePay(w, rows, range, 'OPERATIONS');

test('hourly: regular and overtime tiers priced once each (no stacked base)', () => {
  const d = '2026-11-08';
  const w = worker([rec('a', d, '08:00', '19:00')], { arrangements: [reviewed({ [d]: 480 })] });
  const p = pay(w, [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40 })]);
  assert.deepEqual([w.legal.regular, w.legal.overtime125, w.legal.overtime150], [8 * H, 2 * H, H]);
  assert.equal(p.base_pay, 11 * 40);
  assert.ok(Math.abs(p.premium_pay - (2 * 40 * 0.25 + 1 * 40 * 0.5)) < 1e-9);
  assert.deepEqual(p.flags, []);
  assert.equal(p.complete, true);
});

test('weekly-rest time beyond the reviewed daily limit is split into 175% / 200% tiers', () => {
  const d = '2026-11-14'; // Saturday
  const p0 = reviewed({ [d]: 480 }, { special_windows: [{ kind: 'weekly_rest', start_at: at('2026-11-13', '17:00'), end_at: at(d, '19:00') }] });
  const w = worker([rec('s', d, '06:00', '18:00')], { arrangements: [p0] });
  assert.deepEqual([w.legal.weekly_rest, w.legal.weekly_rest_ot175, w.legal.weekly_rest_ot200], [8 * H, 2 * H, 2 * H]);
  const p = pay(w, [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40 })]);
  assert.ok(Math.abs(p.premium_pay - (8 * 40 * 0.5 + 2 * 40 * 0.75 + 2 * 40 * 1)) < 1e-9);
  assert.equal(p.complete, false, 'weekly-rest weeks stay flagged for review');
});

test('daily: counts verified days only; multiple sessions on one day count once', () => {
  const w = worker([rec('a', '2026-11-08', '08:00', '12:00'), rec('b', '2026-11-08', '13:00', '17:00'), rec('c', '2026-11-09', '08:00', '16:00')]);
  const p = pay(w, [emp('e1', { compensation_type: 'DAILY', daily_wage: 550 })]);
  assert.equal(p.daily_shifts, 2);
  assert.equal(p.base_pay, 2 * 550, 'one daily wage per worked date');
  assert.deepEqual(p.math.filter((m) => m.code === 'DAYS').map((m) => [m.qty, m.rate, m.amount]), [[2, 550, 1100]]);
  assert.ok(p.flags.includes('DAILY_DEFINITION'), 'missing written work-day definition stays flagged');
  assert.equal(p.total_pay, null);
});

test('monthly: full month base; mid-month change is split per arrangement and flagged for proration', () => {
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00'), rec('b', '2026-11-20', '08:00', '16:00')]);
  const full = pay(w, [emp('e1', { compensation_type: 'MONTHLY', monthly_salary: 12000 })]);
  assert.equal(full.base_pay, 12000);
  const split = pay(w, [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40, effective_through: '2026-11-15' }),
    emp('e2', { compensation_type: 'MONTHLY', monthly_salary: 12000, effective_from: '2026-11-16' })]);
  assert.equal(split.lines.length, 2);
  assert.deepEqual(split.lines.map((l) => l.days), [1, 1]);
  assert.ok(split.flags.includes('MONTHLY_PRORATION'));
  assert.equal(split.complete, false);
});

test('global overtime is separate from monthly base and never priced without documented review', () => {
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00')]);
  const terms = { compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', monthly_salary: 12000, global_overtime_amount: 1000 };
  const unreviewed = pay(w, [emp('e1', terms)]);
  assert.deepEqual([unreviewed.base_pay, unreviewed.global_overtime_pay, unreviewed.calculated_pay, unreviewed.total_pay], [12000, 0, 12000, null]);
  assert.ok(unreviewed.unpriced.some((u) => u.code === 'GLOBAL_COMPONENT_REVIEW'));
  const reviewed = pay(w, [emp('e1', { ...terms, global_overtime_review_status: 'DOCUMENTED_AND_REVIEWED' })]);
  assert.deepEqual([reviewed.base_pay, reviewed.global_overtime_pay, reviewed.calculated_pay, reviewed.total_pay], [12000, 1000, 13000, null]);
});

test('global component: 14,000 + 3,000 shown as 17,000; paid once, not per overtime hour', () => {
  const d = '2026-11-08';
  const w = worker([rec('a', d, '08:00', '19:00')], { arrangements: [reviewed({ [d]: 480 })] }); // 2h@125% + 1h@150%
  const terms = { compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', monthly_salary: 14000, global_overtime_amount: 3000,
    global_overtime_review_status: 'DOCUMENTED_AND_REVIEWED', monthly_hours_divisor: 182, global_overtime_covered_hours: 40 };
  const p = pay(w, [emp('e1', terms)]);
  assert.deepEqual([p.global_component, p.contract_total, p.base_pay, p.global_overtime_pay, p.premium_pay], [3000, 17000, 14000, 3000, 0]);
  const c = p.global_checks[0];
  near(c.actual_value, (2 * 1.25 + 1.5) * 14000 / 182);
  assert.equal(c.difference, 0);
  assert.equal(p.calculated_pay, 17000);
  assert.ok(!p.flags.includes('GLOBAL_COVERAGE_MISSING') && !p.flags.includes('GLOBAL_HOURS_EXCEEDED'));
});

test('global component: shortfall becomes a difference; coverage gaps and weekly rest are flagged, never assumed covered', () => {
  const days = Object.fromEntries(['08', '09', '10', '11', '12'].map((x) => [`2026-11-${x}`, 480]));
  const w = worker(Object.keys(days).map((d, i) => rec(`o${i}`, d, '06:00', '20:00')), { arrangements: [reviewed(days)] }); // 6h OT/day
  const terms = { compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', monthly_salary: 14000, global_overtime_amount: 1000,
    global_overtime_review_status: 'DOCUMENTED_AND_REVIEWED', monthly_hours_divisor: 182 };
  const p = pay(w, [emp('e1', terms)]);
  const c = p.global_checks[0];
  near(c.actual_value, 5 * (2 * 1.25 + 4 * 1.5) * 14000 / 182);
  near(p.premium_pay, c.actual_value - 1000);
  assert.ok(p.flags.includes('GLOBAL_COVERAGE_MISSING'), 'no documented covered hours = not unlimited');
  assert.equal(p.total_pay, null);
  assert.ok(pay(w, [emp('e1', { ...terms, global_overtime_covered_hours: 20 })]).flags.includes('GLOBAL_HOURS_EXCEEDED'));
  const unreviewed = pay(w, [emp('e1', { ...terms, global_overtime_review_status: 'REQUIRES_REVIEW' })]);
  assert.equal(unreviewed.premium_pay, 0);
  assert.ok(unreviewed.flags.includes('GLOBAL_DIFFERENCE'));
  const sat = '2026-11-14';
  const rest = worker([rec('s', sat, '09:00', '13:00')], { arrangements: [reviewed({ [sat]: 480 }, { special_windows: [restWindow] })] });
  assert.ok(pay(rest, [emp('e1', terms)]).unpriced.some((u) => u.code === 'GLOBAL_REST'));
});

test('monthly overtime needs a configured divisor (never a hardcoded 182)', () => {
  const d = '2026-11-08';
  const w = worker([rec('a', d, '08:00', '19:00')], { arrangements: [reviewed({ [d]: 480 })] });
  assert.ok(pay(w, [emp('e1', { compensation_type: 'MONTHLY', monthly_salary: 9100 })]).flags.includes('MONTHLY_DIVISOR'));
  const p = pay(w, [emp('e1', { compensation_type: 'MONTHLY', monthly_salary: 9100, monthly_hours_divisor: 182 })]);
  assert.ok(Math.abs(p.premium_pay - (2 * 50 * 1.25 + 1 * 50 * 1.5)) < 1e-9);
});

const duty = (date, extra = {}) => ({ date, shift_id: `s-${date}`, excluded: false, ...extra });
const withDuties = (w, duties) => Object.assign(w, { konan_duties: duties });

test('konan comes only from the published schedule: attendance flags and night clocking add nothing', () => {
  const base = { compensation_type: 'HOURLY', hourly_wage: 40, night_shift_allowance: 250 };
  const plain = pay(worker([rec('n', '2026-11-10', '20:00', '06:00', { konan_duty: true })]), [emp('e1', base)]);
  assert.equal(plain.night_allowance, 0, 'an attendance konan flag is not a duty');
  const one = pay(withDuties(worker([rec('d', '2026-11-11', '09:00', '13:00')]), [duty('2026-11-10')]), [emp('e1', base)]);
  assert.equal(one.night_shifts, 1, 'a scheduled duty with no attendance still counts');
  assert.equal(one.night_allowance, 250);
});

test('konan: six duties × 250 = 1,500; duplicate date once; excluded and out-of-month duties not paid; no rate flagged', () => {
  const base = { compensation_type: 'HOURLY', hourly_wage: 40, night_shift_allowance: 250 };
  const six = ['02', '04', '06', '09', '12', '15'].map((d) => duty(`2026-11-${d}`));
  const w = withDuties(worker([rec('a', '2026-11-15', '18:00', '20:00'), rec('b', '2026-11-15', '21:00', '07:00')]),
    [...six, duty('2026-11-20', { excluded: true, reason: 'לא בוצעה' }), duty('2026-12-01')]);
  const p = pay(w, [emp('e1', base)]);
  assert.equal(p.night_shifts, 6);
  assert.equal(p.night_allowance, 1500);
  const noRate = pay(withDuties(worker([]), six), [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40 })]);
  assert.equal(noRate.night_allowance, 0);
  assert.ok(noRate.flags.includes('KONAN_RATE'));
  const none = pay(withDuties(worker([]), six), []);
  assert.equal(none.konan_uncovered, 6, 'duties without an arrangement stay visible as unpriced');
});

test('YOMIT: two sessions on one day = 1; a midnight continuation is not a second day; a separate next-day shift is', () => {
  const daily = [emp('e1', { compensation_type: 'DAILY', daily_wage: 550, daily_work_definition: 'משמרת' })];
  const p = pay(worker([rec('a', '2026-11-08', '08:00', '12:00'), rec('b', '2026-11-08', '13:00', '17:00'),
    rec('c', '2026-11-09', '16:00', '23:59'), rec('d', '2026-11-10', '00:00', '01:30'), rec('e', '2026-11-10', '09:00', '15:00')]), daily);
  assert.equal(p.daily_shifts, 3);
  assert.equal(p.base_pay, 3 * 550);
});

test('operational Shabbat: Friday counts only with work from 14:00, Saturday counts once; supplement flagged vs statutory', () => {
  const terms = [emp('e1', { compensation_type: 'DAILY', daily_wage: 550, daily_work_definition: 'משמרת', shabbat_supplement: 100 })];
  const p = pay(worker([rec('f1', '2026-11-13', '07:00', '13:00'), rec('f2', '2026-11-20', '10:00', '18:00'),
    rec('s1', '2026-11-21', '07:00', '11:00'), rec('s2', '2026-11-21', '12:00', '15:00')]), terms);
  assert.equal(p.shabbat_shifts, 2, 'Fri 20 (after 14:00) + Sat 21; Fri 13 ended 13:00');
  assert.equal(p.shabbat_allowance, 200);
  assert.ok(p.flags.includes('SHABBAT_STATUTORY'));
});

test('hourly method A: mutually exclusive buckets at full multipliers; no base counted twice', () => {
  const d = '2026-11-14';
  const w = worker([rec('s', d, '06:00', '18:00')], { arrangements: [reviewed({ [d]: 480 }, { special_windows: [{ kind: 'weekly_rest', start_at: at('2026-11-13', '17:00'), end_at: at(d, '19:00') }] })] });
  const p = pay(w, [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40 })]);
  assert.deepEqual(p.math.map((m) => [m.code, m.qty, m.factor ?? 1]), [['weekly_rest', 8, 1.5], ['weekly_rest_ot175', 2, 1.75], ['weekly_rest_ot200', 2, 2]]);
  near(p.math.reduce((n, m) => n + m.amount, 0), p.base_pay + p.premium_pay);
});

test('unverified attendance or missing arrangement keeps results non-final', () => {
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00', { needs_review: true })]);
  assert.ok(pay(w, [emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40 })]).flags.includes('NOT_VERIFIED'));
  assert.ok(pay(worker([rec('a', '2026-11-08', '08:00', '16:00')]), []).flags.includes('NO_ARRANGEMENT'));
});

test('simplified form: empty advanced settings are stored as requires-review; konan rate needs no time window', () => {
  const v = validateArrangement({ worker_profile_id: W, effective_from: '2026-12-01', compensation_type: 'DAILY', daily_wage: 600 });
  assert.equal(v.value.legal_framework, 'REQUIRES_REVIEW');
  assert.equal(v.value.workweek_days, undefined);
  assert.equal(configStatus(v.value), 'REQUIRES_REVIEW');
  assert.ok(validateArrangement({ worker_profile_id: W, effective_from: '2026-12-01', compensation_type: 'DAILY', daily_wage: 600, night_shift_allowance: -1 }).error);
  const n = validateArrangement({ worker_profile_id: W, effective_from: '2026-12-01', compensation_type: 'DAILY', daily_wage: 600, night_shift_allowance: 250, night_rule_start: '22:00' });
  assert.equal(n.value.night_shift_allowance, 250);
  assert.equal(n.value.night_rule_start, undefined);
  assert.equal(configStatus({ ...settled, night_shift_allowance: 250 }), 'COMPLETE');
});

// ── V2 safety review ─────────────────────────────────────────────────────────────────────────────
const hourly = (extra = {}) => emp('e1', { compensation_type: 'HOURLY', hourly_wage: 40, ...extra });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const restWindow = { kind: 'weekly_rest', start_at: at('2026-11-13', '17:00'), end_at: at('2026-11-14', '19:00') };

test('mixed day, rest first: ordinary time after the rest window is overtime, not regular', () => {
  const d = '2026-11-14'; // Saturday: 10:00–19:00 rest (9h), 19:00–21:00 ordinary (2h), limit 8h
  const w = worker([rec('s', d, '10:00', '21:00')], { arrangements: [reviewed({ [d]: 480 }, { special_windows: [restWindow] })] });
  const l = w.legal;
  assert.deepEqual([l.weekly_rest, l.weekly_rest_ot175, l.weekly_rest_ot200, l.regular, l.overtime125, l.overtime150], [8 * H, H, 0, 0, H, H]);
  const p = pay(w, [hourly()]);
  near(p.base_pay, 11 * 40);
  near(p.premium_pay, 8 * 40 * 0.5 + 1 * 40 * 0.75 + 1 * 40 * 0.25 + 1 * 40 * 0.5);
});

test('mixed day, ordinary first: the first-two-overtime-hours allowance is shared chronologically', () => {
  const d = '2026-11-13'; // Friday: 08:00–17:00 ordinary (9h), 17:00–19:00 rest (2h), limit 8h
  const w = worker([rec('f', d, '08:00', '19:00')], { arrangements: [reviewed({ [d]: 480 }, { special_windows: [restWindow] })] });
  const l = w.legal;
  assert.deepEqual([l.regular, l.overtime125, l.overtime150, l.weekly_rest, l.weekly_rest_ot175, l.weekly_rest_ot200], [8 * H, H, 0, 0, H, H]);
  assert.equal(Object.values(l).reduce((a, b) => a + b), w.hours.verified, 'every minute classified exactly once');
});

test('verified weekly-rest hours over the weekly threshold receive weekly overtime without double-counting', () => {
  const days = { '2026-11-08': 480, '2026-11-09': 480, '2026-11-10': 480, '2026-11-11': 480, '2026-11-12': 480, '2026-11-14': 480 };
  const w = worker([...Object.keys(days).slice(0, 5).map((d, i) => rec(`o${i}`, d, '08:00', '16:00')),
    rec('rest1', '2026-11-14', '09:00', '12:00'), rec('rest2', '2026-11-14', '13:00', '16:00')],
  { arrangements: [reviewed(days, { special_windows: [restWindow] })] });
  assert.deepEqual([w.legal.regular, w.legal.weekly_rest, w.legal.weekly_rest_ot175, w.legal.weekly_rest_ot200], [40 * H, 2 * H, 2 * H, 2 * H]);
  const day = w.days.at(-1);
  assert.deepEqual(day.rows.map((r) => [r.legal.weekly_rest, r.legal.weekly_rest_ot175, r.legal.weekly_rest_ot200]), [[2 * H, H, 0], [0, H, 2 * H]]);
  assert.equal(Object.values(day.legal).reduce((n, x) => n + x), day.hours.verified);
});

test('no premium from an unverified threshold: a missing daily limit leaves the whole week unresolved', () => {
  const d = '2026-11-14';
  const w = worker([rec('s', d, '10:00', '21:00')], { arrangements: [reviewed({}, { special_windows: [restWindow] })] });
  assert.equal(w.legal.unresolved, 11 * H);
  assert.equal(w.legal.weekly_rest + w.legal.weekly_rest_ot175 + w.legal.weekly_rest_ot200, 0);
  const p = pay(w, [hourly()]);
  assert.equal(p.base_pay, 11 * 40, 'every verified hour earns the base rate once');
  assert.equal(p.premium_pay, 0, 'no premium without a verified threshold');
  assert.equal(p.total_pay, null);
  assert.deepEqual(p.unpriced, [{ code: 'PREMIUM_UNKNOWN', ms: 11 * H }]);
});

test('unclassified hours earn only the base rate (premium unknown) and there is no total', () => {
  const p = pay(worker([rec('a', '2026-11-08', '08:00', '16:00')]), [hourly()]);
  assert.equal(p.base_pay, 320);
  assert.equal(p.calculated_pay, 320);
  assert.ok(p.flags.includes('RULE_SETTINGS'));
  assert.deepEqual(p.rule_gaps, ['daily_regular_hours', 'weekly_regular_hours', 'weekly_rest_start', 'weekly_rest_hours']);
  assert.equal(p.total_pay, null);
  assert.deepEqual(p.unpriced, [{ code: 'PREMIUM_UNKNOWN', ms: 8 * H }]);
});

test('daily: an overnight session is one shift, not two', () => {
  const p = pay(worker([rec('n', '2026-11-10', '20:00', '06:00')]), [emp('e1', { compensation_type: 'DAILY', daily_wage: 550, daily_work_definition: 'משמרת' })]);
  assert.equal(p.daily_shifts, 1);
  assert.equal(p.base_pay, 550);
  assert.equal(p.total_pay, null, 'daily-paid overtime is unpriced');
  assert.ok(p.unpriced.some((u) => u.code === 'DAILY_OVERTIME'));
});

test('partial-month monthly salary: no base, no total, proration listed as unpriced', () => {
  const p = pay(worker([rec('a', '2026-11-20', '08:00', '16:00')]), [emp('e1', { compensation_type: 'MONTHLY', monthly_salary: 12000, effective_from: '2026-11-16' })]);
  assert.equal(p.total_pay, null);
  assert.ok(p.unpriced.some((u) => u.code === 'MONTHLY_PRORATION'));
});

test('historical effective-dated wages: each day priced at the wage in effect that day', () => {
  const days = { '2026-11-08': 480, '2026-11-20': 480 };
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00'), rec('b', '2026-11-20', '08:00', '16:00')], { arrangements: [reviewed(days)] });
  const p = pay(w, [hourly({ effective_through: '2026-11-15' }), emp('e2', { compensation_type: 'HOURLY', hourly_wage: 45, effective_from: '2026-11-16' })]);
  assert.deepEqual(p.lines.map((l) => l.base_pay), [8 * 40, 8 * 45]);
  assert.equal(p.total_pay, 8 * 40 + 8 * 45);
  assert.equal(p.complete, true);
});

test('retroactive update from Nov 1 before a later arrangement: each date is priced at the wage in effect after the change', async () => {
  const { planChange } = await import('./employmentReconcile.js');
  const days = { '2026-11-08': 480, '2026-11-29': 480 };
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00'), rec('b', '2026-11-29', '08:00', '16:00')], { arrangements: [reviewed(days)] });
  const existing = [hourly({ id: 'old', effective_through: '2026-10-31' }), emp('nov29', { compensation_type: 'HOURLY', hourly_wage: 50, effective_from: '2026-11-29' })];
  existing[0].effective_from = '2026-10-01';
  // Before the correction, Nov 8 has no arrangement and stays unpriced.
  assert.ok(pay(w, existing).flags.includes('NO_ARRANGEMENT'));
  const { plan } = planChange({ existing, mode: 'UPDATE', input: { worker_profile_id: W, ...settled, compensation_type: 'HOURLY', hourly_wage: 45, effective_from: '2026-11-01' }, today: '2026-11-30' });
  const rows = [...existing.map((a) => (plan.voids.includes(a.id) ? { ...a, status: 'VOIDED' } : a)), ...plan.creates.map((r, i) => ({ id: `n${i}`, status: 'ACTIVE', ...r }))];
  const p = pay(w, rows);
  assert.deepEqual(p.lines.map((l) => [l.effective_from, l.base_pay]).sort(), [['2026-11-01', 8 * 45], ['2026-11-29', 8 * 50]]);
  assert.equal(p.total_pay, 8 * 45 + 8 * 50);
});

test('a current month does not produce a final payable amount even for priced hours', () => {
  const w = worker([rec('a', '2026-11-08', '08:00', '16:00')], { arrangements: [reviewed({ '2026-11-08': 480 })] });
  const p = preparePay(w, [hourly()], payrollRange('2026-11'), 'OPERATIONS', new Date('2026-11-30T16:00:00Z'));
  assert.equal(p.calculated_pay, 320);
  assert.equal(p.total_pay, null);
  assert.ok(p.flags.includes('MONTH_OPEN'));
});

test('days without an arrangement stay unpriced with their hours; inputs are never mutated', () => {
  const records = [rec('a', '2026-11-08', '08:00', '16:00'), rec('b', '2026-11-20', '08:00', '16:00')].map(Object.freeze);
  const before = JSON.stringify(records);
  const w = worker(records, { arrangements: [reviewed({ '2026-11-08': 480, '2026-11-20': 480 })] });
  const p = pay(w, [hourly({ effective_from: '2026-11-10' })]);
  assert.ok(p.flags.includes('NO_ARRANGEMENT'));
  assert.deepEqual(p.unpriced, [{ code: 'NO_ARRANGEMENT', ms: 8 * H }]);
  assert.equal(p.total_pay, null);
  assert.equal(JSON.stringify(records), before);
});