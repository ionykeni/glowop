// Run: node --test tests/payrollXlsx.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { payrollWorkbook, israelSerial, payrollXlsxName } from '../src/components/attendance/payrollXlsx.js';
import { buildPayrollHoursReport } from '../base44/shared/payrollHoursReport.js';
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
  assert.match(f['xl/styles.xml'], /\[h\]:mm/);
  for (const s of ['xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.match(f[s], /rightToLeft="1"/);
  assert.match(f['xl/worksheets/sheet1.xml'], /שעתי/);
  assert.match(f['xl/worksheets/sheet1.xml'], /לא הוגדר/);
});

test('XLSX duration totals reconcile exactly with the report totals used by the screen and PDF', () => {
  const f = unzip(payrollWorkbook(report, 'נובמבר 2026'));
  assert.deepEqual(values(f['xl/worksheets/sheet1.xml'], 'D').map((v) => Math.round(v * 86_400_000)),
    [...report.workers.map((w) => w.hours.verified), report.team.hours.verified]);
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'G')), report.team.hours.verified);
  const all = report.team.hours;
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'F')), all.verified + all.unverified + all.active + all.pending);
  assert.equal(ms(values(f['xl/worksheets/sheet2.xml'], 'M')), report.team.legal.unresolved);
  assert.equal(report.team.hours.verified, 8 * H + 17 * 60_000 + 7 * H);
});

test('Israel local clock times and single-worker naming', () => {
  const serial = israelSerial('2026-11-08T06:00:00Z').v; // 08:00 Israel
  assert.equal(Math.round((serial % 1) * 24 * 60), 8 * 60);
  assert.equal(payrollXlsxName({ ...report, worker_id: 'w1', workers: [report.workers[0]] }), 'דוח-שעות-לשכר-2026-11-עובד-א.xlsx');
});