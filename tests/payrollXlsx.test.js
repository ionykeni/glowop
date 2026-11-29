// Run: node --test tests/payrollXlsx.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { payrollWorkbook, israelSerial, payrollXlsxName } from '../src/components/attendance/payrollXlsx.js';
import { buildPayrollHoursReport } from '../base44/shared/payrollHoursReport.js';
import { payPrepWorkbook } from '../src/components/employees/payroll/payPrepXlsx.js';
import { decimalHours, duration } from '../src/components/attendance/payrollPresentation.js';
import { payrollRange } from '../base44/shared/payrollHoursCalendar.js';

const H = 3_600_000;
const profiles = [{ id: 'w1', full_name: 'עובד א' }, { id: 'w2', full_name: 'עובד ב' }];
const rec = (id, worker, start, end, extra = {}) => ({ id, worker_profile_id: worker, status: 'CLOSED', effective_start_at: start, effective_end_at: end, ...extra });
const records = [rec('a', 'w1', '2026-11-08T06:00:00Z', '2026-11-08T14:17:00Z'), rec('b', 'w1', '2026-11-09T20:00:00Z', '2026-11-10T03:00:00Z'),
  rec('c', 'w2', '2026-11-11T05:00:00Z', '2026-11-11T09:00:00Z', { status: 'AUTO_CLOSED', needs_review: true })];
const built = buildPayrollHoursReport({ records, requests: [], arrangements: [], profiles, employment: new Map([['w1', { compensation_types: ['HOURLY'], status: 'COMPLETE' }]]),
  range: payrollRange('2026-11'), now: Date.parse('2026-12-02T00:00:00Z') });
const report = { ...built, month: '2026-11', worker_id: null, generated_at: '2026-12-02T00:00:00Z' };

const unzip = (bytes) => {
  const files = {}, view = new DataView(bytes.buffer);
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const size = view.getUint32(at + 18, true), nameLen = view.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.slice(at + 30, at + 30 + nameLen));
    files[name] = new TextDecoder().decode(bytes.slice(at + 30 + nameLen, at + 30 + nameLen + size));
    at += 30 + nameLen + size;
  }
  return files;
};
const values = (xml, col) => [...xml.matchAll(new RegExp(`<c r="${col}(\\d+)"[^>]*><v>([^<]+)</v>`, 'g'))].map((m) => Number(m[2]));
const ms = (list) => Math.round(list.reduce((n, v) => n + v * 86_400_000, 0));

test('workbook has two RTL sheets with [h]:mm durations and no wage data', () => {
  const bytes = payrollWorkbook(report, 'נובמבר 2026');
  writeFileSync('/tmp/payroll-test.xlsx', bytes);
  const f = unzip(bytes);
  assert.match(f['xl/workbook.xml'], /סיכום עובדים.*פירוט שעות/);
  assert.match(f['xl/styles.xml'], /\[hh\]:mm/);
  assert.doesNotMatch(f['xl/styles.xml'], /AM\/PM/);
  for (const s of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.match(f[s], /rightToLeft="1"/);
  assert.match(f['xl/worksheets/sheet1.xml'], /שעתי/);
  assert.match(f['xl/worksheets/sheet1.xml'], /לא הוגדר/);
});

test('XLSX duration totals reconcile exactly with the report totals used by the screen and PDF', () => {
  const f = unzip(payrollWorkbook(report, 'נובמבר 2026'));
  assert.deepEqual(values(f['xl/worksheets/sheet1.xml'], 'D').map((v) => Math.round(v * 86_400_000)),
    [...report.workers.map((w) => w.hours.verified), report.team.hours.verified]);
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'J')), report.team.hours.verified);
  const all = report.team.hours;
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'H')), all.verified + all.unverified + all.active + all.pending);
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'S')), report.team.legal.unresolved);
  // Decimal hours are a time conversion of the same milliseconds (never 01:30 → 1.30).
  assert.deepEqual(values(f['xl/worksheets/sheet1.xml'], 'E'), [...report.workers.map((w) => w.hours.verified / H), report.team.hours.verified / H]);
  assert.equal(report.team.hours.verified, 8 * H + 17 * 60_000 + 7 * H);
});

test('decimal hours and HH:mm display', () => {
  assert.equal(decimalHours(90 * 60_000), 1.5);
  assert.equal(decimalHours(75 * 60_000), 1.25);
  assert.ok(Math.abs(decimalHours(110 * 60_000) - 1.8333333333) < 1e-9);
  assert.equal(duration(90 * 60_000 + 59_000), '01:30');
  assert.equal(duration(23 * H + 50 * 60_000), '23:50');
});

test('general export has no money; confidential export appends pay columns and team subtotals', () => {
  const general = unzip(payrollWorkbook(report, 'נובמבר 2026'))['xl/worksheets/sheet1.xml'];
  assert.doesNotMatch(general, /שכר בסיס|תוספת לילה/);
  const pay = report.workers.map((w, i) => ({ worker_profile_id: w.id, team: i ? 'HOUSEKEEPING' : 'OPERATIONS', lines: [{ compensation_type: 'HOURLY' }],
    daily_shifts: w.worked_days, night_shifts: null, night_allowance: 0, base_pay: 100 * (i + 1), premium_pay: 0, calculated_pay: 100 * (i + 1), total_pay: null,
    unpriced: [{ code: 'PREMIUM_UNKNOWN', ms: 90 * 60_000 }], complete: false, flags: ['NOT_VERIFIED', 'PREMIUM_UNKNOWN'] }));
  const f = unzip(payPrepWorkbook({ report, pay }, 'נובמבר 2026'));
  assert.match(f['xl/worksheets/sheet1.xml'], /שכר בסיס/);
  assert.match(f['xl/worksheets/sheet1.xml'], /סה״כ צוות/);
  assert.match(f['xl/workbook.xml'], /סיכום עובדים.*פירוט שעות/);
  // An incomplete worker never gets a total cell: the estimate is labelled and the unpriced hours are listed.
  assert.match(f['xl/worksheets/sheet1.xml'], /אין סה״כ – קיימים רכיבים שלא תומחרו/);
  assert.match(f['xl/worksheets/sheet1.xml'], /רכיבים שחושבו \(הערכה\)/);
  assert.match(f['xl/worksheets/sheet1.xml'], /\(01:30\)/);
});

test('both exports store exact decimal hours (01:30 = 1.5, 01:50 = 1.8333…) and [hh]:mm serials, unrounded', () => {
  const recs = [rec('x', 'w1', '2026-11-08T06:00:00Z', '2026-11-08T07:30:00Z'), rec('y', 'w2', '2026-11-09T06:00:00Z', '2026-11-09T07:50:00Z')];
  const b = buildPayrollHoursReport({ records: recs, requests: [], arrangements: [], profiles, range: payrollRange('2026-11'), now: Date.parse('2026-12-02T00:00:00Z') });
  const r = { ...b, month: '2026-11', worker_id: null, generated_at: '2026-12-02T00:00:00Z' };
  const pay = r.workers.map((w) => ({ worker_profile_id: w.id, team: 'OPERATIONS', lines: [], daily_shifts: 1, night_shifts: null, night_allowance: 0,
    base_pay: null, premium_pay: 0, calculated_pay: 0, total_pay: null, unpriced: [], complete: false, flags: [] }));
  for (const bytes of [payrollWorkbook(r, 'נובמבר 2026'), payPrepWorkbook({ report: r, pay }, 'נובמבר 2026')]) {
    const files = unzip(bytes), xml = files['xl/worksheets/sheet1.xml'];
    assert.deepEqual(values(xml, 'E').slice(0, 2), [1.5, 110 / 60], 'decimal column keeps full precision');
    assert.deepEqual(values(xml, 'D').slice(0, 2), [90 / 1440, 110 / 1440], 'duration column is an exact Excel day fraction');
    assert.match(files['xl/styles.xml'], /formatCode="\[hh\]:mm"/);
  }
  assert.equal(110 / 60, 1.8333333333333333);
  assert.equal(duration(110 * 60_000), '01:50');
  assert.equal(decimalHours(110 * 60_000), 110 / 60);
});

test('Israel local clock times and single-worker naming', () => {
  const serial = israelSerial('2026-11-08T06:00:00Z').v; // 08:00 Israel
  assert.equal(Math.round((serial % 1) * 24 * 60), 8 * 60);
  assert.equal(payrollXlsxName({ ...report, worker_id: 'w1', workers: [report.workers[0]] }), 'דוח-שעות-לשכר-2026-11-עובד-א.xlsx');
});