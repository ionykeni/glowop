// Run: node --test tests/payrollReconcileXlsx.test.js (SIMULATED October fixtures; writes only /tmp/glow-confidential-2026-10.xlsx).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { localToUtcMs } from '../base44/shared/workScheduleReport.js';
import { payrollRange } from '../base44/shared/payrollHoursCalendar.js';
import { buildPayrollHoursReport } from '../base44/shared/payrollHoursReport.js';
import { preparePay } from '../base44/shared/payrollPay.js';
import { derivedHoursArrangements } from '../base44/shared/payrollHoursRules.js';
import { payPrepWorkbook } from '../src/components/employees/payroll/payPrepXlsx.js';
import { payrollWorkbook } from '../src/components/attendance/payrollXlsx.js';
import { attachPayrollExportIndicators } from '../base44/shared/payrollExportIndicators.js';

const oct = payrollRange('2026-10'), closed = new Date('2026-12-05T10:00:00Z');
const rules = { legal_framework: 'IL_HOURS_OF_WORK_AND_REST_LAW', overtime_review_status: 'STATUTORY_RULES_APPLY', holiday_calendar: 'ISRAEL_JEWISH',
  weekly_rest_day: 'SATURDAY', daily_regular_hours: 8, weekly_regular_hours: 42, weekly_rest_start: '16:00', weekly_rest_hours: 36 };
const d = (n) => `2026-10-${String(n).padStart(2, '0')}`;
const session = (w, date, start, minutes, extra = {}) => {
  const s = localToUtcMs(date, start);
  return { id: `${w}-${date}`, worker_profile_id: w, status: 'CLOSED', local_date: date, effective_start_at: new Date(s).toISOString(),
    effective_end_at: new Date(s + minutes * 60_000).toISOString(), ...extra };
};
const unzip = (bytes) => {
  const files = {}, view = new DataView(bytes.buffer), text = new TextDecoder();
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const size = view.getUint32(at + 18, true), len = view.getUint16(at + 26, true);
    files[text.decode(bytes.slice(at + 30, at + 30 + len))] = text.decode(bytes.slice(at + 30 + len, at + 30 + len + size));
    at += 30 + len + size;
  }
  return files;
};

test('confidential XLSX: salary lines and SUGGESTED SALARY are numeric formulas under each employee; general workbook has no wages', () => {
  const dor = [1, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 26, 27, 28, 29].map((n) => session('dor', d(n), '08:00', 480));
  const omri = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 18].map((n) => session('omri', d(n), '08:00', 480)).concat(session('omri', d(19), '08:00', 129.6));
  const emp = [{ id: 'a-dor', worker_profile_id: 'dor', status: 'ACTIVE', effective_from: '2026-09-01', ...rules, compensation_type: 'DAILY', daily_wage: 600, daily_work_definition: 'משמרת', night_shift_allowance: 250 },
    { id: 'a-omri', worker_profile_id: 'omri', status: 'ACTIVE', effective_from: '2026-09-01', ...rules, compensation_type: 'MONTHLY', monthly_salary: 13333, monthly_hours_divisor: 182, monthly_proration: 'HOURS_WORKED' }];
  const built = buildPayrollHoursReport({ records: [...dor, ...omri], requests: [], arrangements: derivedHoursArrangements(emp, oct), range: oct, now: closed.getTime(),
    profiles: [{ id: 'dor', full_name: 'דור' }, { id: 'omri', full_name: 'עומרי' }] });
  const report = { ...built, month: '2026-10', worker_id: null, generated_at: closed.toISOString(), payroll_ready: false };
  report.workers.find((w) => w.id === 'dor').konan_duties = [1, 5, 6].map((n) => ({ date: d(n), shift_id: `s${n}`, excluded: false }));
  attachPayrollExportIndicators(report.workers, emp, oct);
  const pay = report.workers.map((w) => preparePay(w, emp, oct, 'OPERATIONS', closed));
  const bytes = payPrepWorkbook({ report, pay });
  writeFileSync('/tmp/glow-confidential-2026-10.xlsx', bytes);
  const files = unzip(bytes), all = files['xl/worksheets/sheet1.xml'];
  const amounts = [...all.matchAll(/<c r="F\d+"[^>]*><f>[^<]*<\/f><v>([^<]+)<\/v>/g)].map((m) => Number(m[1]));
  for (const v of [12000, 750, 12750]) assert.ok(amounts.includes(v), `DOR ${v} is a numeric formula cell`);
  assert.ok(amounts.some((v) => Math.abs(v - 90.16 / 182 * 13333) < 1e-6), 'OMRI (90.16 / 182) × 13,333 numeric');
  assert.match(all, /<c r="B\d+"[^>]*><v>20<\/v>/, 'quantity 20 days numeric');
  assert.match(all, /<f>13333\/182<\/f>/);
  assert.doesNotMatch(Object.entries(unzip(payrollWorkbook(report))).filter(([k]) => k.includes('worksheets')).map(([, v]) => v).join(''), /12750|13333|ILS/);
});