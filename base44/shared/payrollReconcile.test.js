// Reconciliation against Shahaf's October 2026 workbook (documented totals; the original file is not in the app).
// SIMULATED fixtures only: synthetic sessions built so their minutes equal the documented Connecteam totals.
// Two calculations are kept apart: the HISTORICAL reference method (08:24 rule, comparison only) and the
// SUGGESTED engine result (reviewed statutory settings; PENDING when settings are missing). Nothing is forced.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localToUtcMs } from './workScheduleReport.js';
import { payrollRange } from './payrollHoursCalendar.js';
import { buildPayrollHoursReport } from './payrollHoursReport.js';
import { preparePay } from './payrollPay.js';
import { historicalHours } from './payrollWorkdays.js';
import { derivedHoursArrangements, ruleGaps } from './payrollHoursRules.js';

const H = 3_600_000, MIN = 60_000;
const oct = payrollRange('2026-10'), nov = payrollRange('2026-11'), closed = new Date('2026-12-05T10:00:00Z');
const rules = { legal_framework: 'IL_HOURS_OF_WORK_AND_REST_LAW', overtime_review_status: 'STATUTORY_RULES_APPLY', holiday_calendar: 'ISRAEL_JEWISH',
  weekly_rest_day: 'SATURDAY', daily_regular_hours: 8, weekly_regular_hours: 42, weekly_rest_start: '16:00', weekly_rest_hours: 36 };
const d = (n) => `2026-10-${String(n).padStart(2, '0')}`;
// session(worker, date, 'HH:mm', minutes) — minutes may be fractional (90.16 h etc.)
const session = (w, date, start, minutes, extra = {}) => {
  const s = localToUtcMs(date, start);
  return { id: `${w}-${date}-${start}`, worker_profile_id: w, status: 'CLOSED', local_date: date,
    effective_start_at: new Date(s).toISOString(), effective_end_at: new Date(s + minutes * MIN).toISOString(), ...extra };
};
// `konan` marks the DATE of a published NIGHT_ON_CALL duty for the fixture; it is turned into a schedule duty,
// never read from attendance by the engine.
const konan = { fixture_konan: true };
function run(w, records, terms, range = oct, holidays = [], withRules = true) {
  const emp = [{ id: `${w}-arr`, worker_profile_id: w, status: 'ACTIVE', effective_from: '2026-09-01', ...(withRules ? rules : {}), ...terms }];
  const report = buildPayrollHoursReport({ records, requests: [], arrangements: derivedHoursArrangements(emp, range, holidays),
    profiles: [{ id: w, full_name: w }], range, now: closed.getTime() });
  const worker = report.workers[0];
  worker.konan_duties = [...new Set(records.filter((r) => r.fixture_konan).map((r) => r.local_date))].map((date) => ({ date, shift_id: `s-${date}`, excluded: false }));
  return { w: worker, p: preparePay(worker, emp, range, 'OPERATIONS', closed) };
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ''} ${a} ≠ ${b}`);
const mathTotal = (p) => p.math.reduce((n, m) => n + m.amount, 0);
const hm = (ms) => `${String(Math.floor(ms / H)).padStart(2, '0')}:${String(Math.round(ms % H / MIN)).padStart(2, '0')}`;
const sat = [3, 10, 17, 24, 31];

// ITAY: 150:50 worked = 4 sessions of 08:24+01:28 (05:52 excess), Saturdays 17 (08:13) and 24 (07:07), the rest ≤ 08:24.
const itayRecords = () => {
  const days = [1, 2, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 18, 19].map(d);
  const minutes = [592, 592, 592, 592, ...Array(11).fill(504), 218];
  return [...days.map((day, i) => session('itay', day, '06:00', minutes[i], i < 6 ? konan : {})),
    session('itay', d(17), '07:00', 493), session('itay', d(24), '07:00', 427)];
};
// NADAV: 100:18 worked; Oct 1 15:00–24:00 + Oct 2 00:00–00:10 is ONE continuous shift (+10 min overtime vs. per-session).
const nadavRecords = () => [session('nadav', d(1), '15:00', 540, konan), session('nadav', d(2), '00:00', 10), session('nadav', d(10), '07:00', 509),
  ...[4, 5, 6, 7].map((n) => session('nadav', d(n), '06:00', 624, n < 6 ? konan : {})), session('nadav', d(8), '06:00', 511),
  ...[11, 12, 13].map((n) => session('nadav', d(n), '06:00', 504)), session('nadav', d(14), '06:00', 440)];

test('ITAY — historical 08:24 rule reproduces 150:50 worked, 144:58 normal, 05:52 OT, 15:20 Saturday', () => {
  const { w, p } = run('itay', itayRecords(), { compensation_type: 'HOURLY', hourly_wage: 51, night_shift_allowance: 250 });
  const h = historicalHours(w, oct);
  assert.deepEqual([h.worked, h.normal, h.ot125, h.ot150, h.saturday].map(hm), ['150:50', '144:58', '05:52', '00:00', '15:20']);
  const expected = (8698 / 60) * 51 + (352 / 60) * 51 * 1.25 + (920 / 60) * 51 * 0.5 + 6 * 250;
  near(p.historical.total, expected, 'consistent historical method');
  // Shahaf's October sheet: 151 × 51 + 5.9 × 51 × 1.25 + 6 × 250 + 15.3 × 51 × 0.5 = 9,967.275 — the 151 already
  // contained the 5:52 overtime (base counted twice) and used rounded decimals.
  near(151 * 51 + 5.9 * 51 * 1.25 + 1500 + 15.3 * 51 * 0.5, 9967.275);
  assert.ok(Math.abs(9967.275 - expected - (352 / 60) * 51) < 15, 'difference = double-counted overtime base + rounding');
  near(mathTotal(p), p.calculated_pay, 'suggested lines equal the engine total (one method, no double base)');
});

test('NADAV — historical rule: 100:18 / 91:20 / 08:58 / 08:29; the midnight continuation is one shift', () => {
  const { w, p } = run('nadav', nadavRecords(), { compensation_type: 'HOURLY', hourly_wage: 51, night_shift_allowance: 250 });
  const h = historicalHours(w, oct);
  assert.deepEqual([h.worked, h.normal, h.ot125, h.ot150, h.saturday].map(hm), ['100:18', '91:20', '08:58', '00:00', '08:29']);
  assert.equal(p.yomit, 11, 'Oct 1 + its 00:00–00:10 continuation = one workday (12 sessions, 11 days)');
  near(p.historical.total, (5480 / 60) * 51 + (538 / 60) * 51 * 1.25 + (509 / 60) * 51 * 0.5 + 3 * 250);
  near(91.3 * 51 + 9 * 51 * 1.25 + 3 * 250 + 8.5 * 51 * 0.5, 6196.8, 'Shahaf used the same structure with rounded hours');
});

test('hourly without reviewed overtime settings: base at 100%, premiums PENDING (never a false zero)', () => {
  const { p } = run('itay', itayRecords(), { compensation_type: 'HOURLY', hourly_wage: 51, night_shift_allowance: 250 }, oct, [], false);
  near(p.base_pay, (9050 / 60) * 51);
  assert.equal(p.premium_pay, 0);
  assert.equal(p.total_pay, null);
  assert.ok(p.unpriced.some((u) => u.code === 'PREMIUM_UNKNOWN' && u.ms === 9050 * MIN));
});

test('AMIR — daily: (19 × 550) + (6 × 250) + (8 × 100) = 12,750; Friday + Saturday each count once', () => {
  const weekdays = [1, 5, 6, 7, 8, 12, 13, 14, 15, 19, 20];
  const records = [...weekdays.map((n, i) => session('amir', d(n), '08:00', 480, i >= 1 && i <= 6 ? konan : {})),
    ...[2, 9, 16, 23].map((n) => session('amir', d(n), '10:00', 480)), ...[3, 10, 17, 24].map((n) => session('amir', d(n), '08:00', 480)),
    session('amir', d(24), '17:00', 60)]; // second clock-in on Saturday 24: still one day
  const { p } = run('amir', records, { compensation_type: 'DAILY', daily_wage: 550, daily_work_definition: 'משמרת', night_shift_allowance: 250, shabbat_supplement: 100 });
  assert.deepEqual([p.daily_shifts, p.night_shifts, p.shabbat_shifts], [19, 6, 8]);
  assert.deepEqual(p.math.map((m) => [m.code, m.qty, m.rate, m.amount]), [['DAYS', 19, 550, 10450], ['KONAN', 6, 250, 1500], ['SHABBAT', 8, 100, 800]]);
  near(p.calculated_pay, 12750);
  near(p.historical.total, 12750);
  assert.equal(p.total_pay, null, 'statutory weekly-rest / overtime of a daily-paid worker is still listed for review');
  assert.ok(p.flags.includes('SHABBAT_STATUTORY'));
});

test('DOR — daily: (20 × 600) + (3 × 250) = 12,750 and complete when nothing is open', () => {
  const days = [1, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 26, 27, 28, 29];
  const { p } = run('dor', days.map((n, i) => session('dor', d(n), '08:00', 480, i < 3 ? konan : {})),
    { compensation_type: 'DAILY', daily_wage: 600, daily_work_definition: 'משמרת', night_shift_allowance: 250 });
  assert.deepEqual([p.daily_shifts, p.night_shifts], [20, 3]);
  near(p.calculated_pay, 12750);
  assert.deepEqual(p.flags, []);
  near(p.total_pay, 12750);
});

test('Saturdays in the fixtures are real Saturdays', () => {
  for (const n of sat) assert.equal(new Date(`${d(n)}T12:00:00Z`).getUTCDay(), 6);
});

test('OMRI — monthly by hours worked: (90.16 / 182) × 13,333 = 6,604.963077', () => {
  const days = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 18];
  const { p } = run('omri', [...days.map((n) => session('omri', d(n), '08:00', 480)), session('omri', d(19), '08:00', 129.6)],
    { compensation_type: 'MONTHLY', monthly_salary: 13333, monthly_hours_divisor: 182, monthly_proration: 'HOURS_WORKED' });
  const m = p.math.find((x) => x.code === 'MONTHLY_HOURS');
  near(m.qty, 90.16); assert.equal(m.divisor, 182); assert.equal(m.salary, 13333);
  near(p.calculated_pay, 90.16 / 182 * 13333);
  near(p.calculated_pay, 6604.963077, 'historical rounding');
});

test('OMER — monthly by hours worked + Konan: (107.5 / 182) × 11,500 + (1 × 250) = 7,042.582418', () => {
  const days = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 18, 19, 20];
  const { p } = run('omer', [...days.map((n, i) => session('omer', d(n), '08:00', 480, i === 0 ? konan : {})), session('omer', d(21), '08:00', 210)],
    { compensation_type: 'MONTHLY', monthly_salary: 11500, monthly_hours_divisor: 182, monthly_proration: 'HOURS_WORKED', night_shift_allowance: 250 });
  near(p.calculated_pay, 107.5 / 182 * 11500 + 250);
  near(p.historical.total, 107.5 / 182 * 11500 + 250);
  assert.ok(Math.abs(p.calculated_pay - 7042.582418) < 1e-6);
});

test('IONATHAN — November: 14,000 + 3,000 = 17,000; ordinary overtime is not paid a second time', () => {
  const nd = (n) => `2026-11-${String(n).padStart(2, '0')}`;
  const records = [session('ion', nd(1), '08:00', 600), session('ion', nd(2), '08:00', 480)]; // 2h overtime on Nov 1
  const { p } = run('ion', records, { compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', monthly_salary: 14000, global_overtime_amount: 3000,
    global_overtime_review_status: 'DOCUMENTED_AND_REVIEWED', monthly_hours_divisor: 182, global_overtime_covered_hours: 40, review_reference: 'חוזה' }, nov);
  assert.deepEqual(p.math.map((m) => [m.code, m.amount]), [['MONTHLY_BASE', 14000], ['GLOBAL_COMPONENT', 3000]]);
  assert.deepEqual([p.contract_total, p.calculated_pay, p.premium_pay], [17000, 17000, 0]);
  assert.equal(p.global_checks[0].difference, 0);
});

test('overtime value above the global component adds only the documented difference', () => {
  const nd = (n) => `2026-11-${String(n).padStart(2, '0')}`;
  const records = [1, 2, 3, 4, 5, 8, 9, 10, 11, 12].map((n) => session('g', nd(n), '06:00', 840)); // 6h OT/day
  const { p } = run('g', records, { compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', monthly_salary: 14000, global_overtime_amount: 3000,
    global_overtime_review_status: 'DOCUMENTED_AND_REVIEWED', monthly_hours_divisor: 182, global_overtime_covered_hours: 40, review_reference: 'חוזה' }, nov);
  const c = p.global_checks[0];
  near(c.actual_value, 10 * (2 * 1.25 + 4 * 1.5) * 14000 / 182);
  near(p.calculated_pay, 17000 + c.actual_value - 3000);
  assert.ok(p.flags.includes('GLOBAL_HOURS_EXCEEDED'), '60 h worked > 40 h documented coverage');
  assert.equal(p.total_pay, null);
});

test('calendar-day proration for a mid-month monthly salary change', () => {
  const emp = [{ id: 'a1', worker_profile_id: 'm', status: 'ACTIVE', effective_from: '2026-11-16', ...rules, compensation_type: 'MONTHLY', monthly_salary: 9000, monthly_proration: 'CALENDAR_DAYS' }];
  const report = buildPayrollHoursReport({ records: [], requests: [], arrangements: [], profiles: [{ id: 'm', full_name: 'm' }], range: nov, now: closed.getTime(), workerId: 'm' });
  const p = preparePay(report.workers[0], emp, nov, 'OPERATIONS', closed);
  near(p.base_pay, 9000 * 15 / 30);
  assert.deepEqual(p.math.map((m) => [m.code, m.qty, m.of]), [['MONTHLY_DAYS', 15, 30]]);
});

test('Konan: one scheduled duty with several attendance sessions counts once; ordinary night work counts zero', () => {
  const records = [session('k', d(5), '21:00', 120, konan), session('k', d(6), '03:00', 60), session('k', d(7), '20:00', 600)];
  const { p } = run('k', records, { compensation_type: 'HOURLY', hourly_wage: 40, night_shift_allowance: 250 });
  assert.equal(p.night_shifts, 1);
  assert.equal(p.night_allowance, 250);
});

test('classification settings: missing fields are named; holiday weeks and night days stay unclassified; night threshold is applied', () => {
  assert.deepEqual(ruleGaps({ legal_framework: 'REQUIRES_REVIEW', overtime_review_status: 'STATUTORY_RULES_APPLY', holiday_calendar: 'ISRAEL_JEWISH', weekly_rest_day: 'SATURDAY' }),
    ['legal_framework', 'daily_regular_hours', 'weekly_regular_hours', 'weekly_rest_start', 'weekly_rest_hours']);
  const hol = run('h', [session('h', d(5), '08:00', 600)], { compensation_type: 'HOURLY', hourly_wage: 40 }, oct, [d(6)]);
  assert.equal(hol.w.legal.unresolved, 10 * H);
  assert.equal(hol.w.review_weeks[0].arrangement_issue, 'HOLIDAY');
  near(hol.p.base_pay, 400, 'base still paid; premium unknown');
  const nightRec = [session('n', d(5), '15:00', 540)]; // 15:00–24:00: 2 h inside 22:00–06:00
  assert.equal(run('n', nightRec, { compensation_type: 'HOURLY', hourly_wage: 40 }).w.legal.unresolved, 9 * H);
  const overnight = [session('o', d(5), '21:00', 540)];
  assert.equal(run('o', overnight, { compensation_type: 'HOURLY', hourly_wage: 40, night_regular_hours: 7 }).w.legal.unresolved, 9 * H, 'cross-midnight shift stays for review');
  const withNight = run('n', nightRec, { compensation_type: 'HOURLY', hourly_wage: 40, night_regular_hours: 7 }).w.legal;
  assert.deepEqual([withNight.regular, withNight.overtime125, withNight.unresolved], [7 * H, 2 * H, 0]);
});

test('pending 13-hour auto-close and open corrections never enter the paid days, only the review flags', () => {
  const records = [session('p', d(5), '08:00', 480), session('p', d(6), '06:00', 780, { status: 'AUTO_CLOSED', needs_review: true }),
    session('p', d(7), '08:00', 480, { is_corrected: true })];
  const { p } = run('p', records, { compensation_type: 'DAILY', daily_wage: 500, daily_work_definition: 'משמרת' });
  assert.equal(p.daily_shifts, 2, 'approved correction counts, pending auto-close does not');
  assert.ok(p.flags.includes('NOT_VERIFIED'));
  assert.equal(p.total_pay, null);
});