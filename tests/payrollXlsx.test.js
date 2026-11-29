// Run: node --test tests/payrollXlsx.test.js (writes only synthetic workbooks to /tmp).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { payrollWorkbook, payrollXlsxName } from '../src/components/attendance/payrollXlsx.js';
import { clockCell, decimalHours, uniqueSheetName } from '../src/components/attendance/payrollWorkbookCells.js';
import { buildPayrollHoursReport } from '../base44/shared/payrollHoursReport.js';
import { preparePay, teamSubtotals } from '../base44/shared/payrollPay.js';
import { payPrepWorkbook } from '../src/components/employees/payroll/payPrepXlsx.js';
import { payrollRange } from '../base44/shared/payrollHoursCalendar.js';

const H = 3_600_000, DAY = 86_400_000, month = '2026-11', range = payrollRange(month);
const profiles = [{ id: 'w1', full_name: 'עובד א', default_team: 'OPERATIONS' }, { id: 'w2', full_name: 'עובד ב', default_team: 'HOUSEKEEPING' }, { id: 'w3', full_name: 'ללא פעילות' }];
const rec = (id, worker, start, end, extra = {}) => ({ id, worker_profile_id: worker, status: 'CLOSED', effective_start_at: `2026-11-${start}Z`, effective_end_at: `2026-11-${end}Z`, ...extra });
const records = [rec('a', 'w1', '08T06:00:00.123', '08T07:30:00.623', { is_corrected: true, clock_in_at: '2026-11-08T05:00:00Z' }),
  rec('b', 'w1', '08T08:00:00', '08T09:50:00'), rec('c', 'w1', '09T20:00:00', '10T03:00:00'),
  rec('d', 'w2', '11T05:00:00', '11T18:00:00', { status: 'AUTO_CLOSED', needs_review: true }),
  rec('e', 'w2', '12T05:00:00', '12T18:00:00', { is_corrected: true }), rec('f', 'w2', '13T05:00:00', '13T16:00:00', { is_corrected: true }),
  rec('g', 'w2', '15T05:00:00', '15T19:00:00', { is_corrected: true }), rec('h', 'w2', '18T07:00:00', '18T08:00:00')];
const requests = [{ id: 'req', worker_profile_id: 'w2', attendance_record_id: 'h', local_date: '2026-11-18', status: 'PENDING', request_type: 'EDIT', note: 'בקשה לדוגמה', requested_start_at: '2026-11-18T06:00:00Z' }];
const generated_at = '2026-12-02T00:00:00Z';
const built = buildPayrollHoursReport({ records, requests, arrangements: [], profiles, range, now: Date.parse(generated_at) });
built.workers.find((w) => w.id === 'w1').days[0].rows[0].employee_note = '=2+2\nתיקון בדיקה';
const report = { ...built, month, worker_id: null, generated_at };
const pay = report.workers.map((w) => preparePay(w, [{ id: 'arr', status: 'ACTIVE', worker_profile_id: 'w1', effective_from: '2026-10-01', compensation_type: 'MONTHLY', monthly_salary: 11777 }], range, w.team));
const confidential = { report, pay, teams: teamSubtotals(pay) };

const unzip = (bytes) => {
  const files = {}, view = new DataView(bytes.buffer);
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const size = view.getUint32(at + 18, true), nameLength = view.getUint16(at + 26, true), text = new TextDecoder();
    files[text.decode(bytes.slice(at + 30, at + 30 + nameLength))] = text.decode(bytes.slice(at + 30 + nameLength, at + 30 + nameLength + size));
    at += 30 + nameLength + size;
  }
  return files;
};
const sheet = (f, i = 1) => f[`xl/worksheets/sheet${i}.xml`];
const minutes = (serials) => Math.round(serials.reduce((n, v) => n + v * DAY, 0));
const numeric = (xml, col, style) => [...xml.matchAll(new RegExp(`<c r="${col}\\d+" s="${style}"><v>([^<]+)</v>`, 'g'))].map((m) => Number(m[1]));
const rows = (xml) => [...xml.matchAll(/<row .*?<\/row>/gs)].map(([r]) => r);

test('both actual XLSX files have grouped daily sessions, individual RTL sheets and narrow A4 layout', () => {
  for (const [name, bytes] of [['attendance', payrollWorkbook(report)], ['confidential', payPrepWorkbook(confidential)]]) {
    writeFileSync(`/tmp/glow-payroll-${name}.xlsx`, bytes);
    const f = unzip(bytes);
    assert.match(f['xl/workbook.xml'], /name="כל העובדים".*name="עובד א".*name="עובד ב"/);
    assert.doesNotMatch(f['xl/workbook.xml'], /name="ללא פעילות"/);
    for (let i = 1; i <= 3; i++) {
      assert.match(sheet(f, i), /rightToLeft="1"/);
      assert.match(sheet(f, i), /fitToWidth="1" fitToHeight="0"/);
      assert.equal([...sheet(f, i).matchAll(/<col /g)].length, 6);
    }
    assert.match(f['xl/styles.xml'], /\[h\]:mm/);
    assert.doesNotMatch(f['xl/styles.xml'], /AM\/PM/);
    assert.match(sheet(f), /ללא פעילות/);
    assert.match(sheet(f), /סה״כ צוות · תפעול/);
    assert.match(sheet(f), /תוקן ואומת/);
    assert.match(sheet(f), /יציאה משוערת/);
    assert.match(sheet(f), /בקשה לדוגמה/);
    assert.match(sheet(f), /כניסה מקורית/);
    assert.match(sheet(f), /t="inlineStr"[^>]*><is><t[^>]*>[^<]*=2\+2/);
    assert.doesNotMatch(sheet(f), /<f[ >]/);
  }
});

test('session, daily, legal, employee, team, and overall totals reconcile with the backend without rounding source milliseconds', () => {
  const f = unzip(payrollWorkbook(report));
  const overview = sheet(f);
  const sessions = rows(overview).filter((r) => / s="(?:15|17)"><v>/.test(r) && /r="E\d+" s="2"/.test(r));
  assert.equal(minutes(sessions.flatMap((r) => numeric(r, 'E', 2))), report.team.hours.verified);
  assert.equal(minutes(numeric(rows(overview).find((r) => r.includes('סה״כ מאומת ליום')), 'E', 5)), 12_000_500);
  assert.equal(minutes(numeric(rows(overview).filter((r) => r.includes('סה״כ מאומת לחודש')).at(-1), 'E', 5)), report.team.hours.verified);
  assert.equal(minutes(numeric(rows(overview).filter((r) => r.includes('נדרש בירור') && /r="E/.test(r)).at(-1), 'E', 2)), report.team.legal.unresolved);
  assert.equal(report.teams.reduce((n, t) => n + t.hours.verified, 0), report.team.hours.verified);
  assert.deepEqual([decimalHours(4_500_000), decimalHours(5_400_000), decimalHours(6_600_000)], [1.25, 1.5, 110 / 60]);
  assert.equal(clockCell('2026-11-08T06:00:00.123Z', '2026-11-08').v, (8 * H + 123) / DAY);
  assert.equal(clockCell('2026-11-10T03:00:00Z', '2026-11-09').s, 17);
});

test('salary never enters the general workbook; confidential estimates are not final', () => {
  const g = unzip(payrollWorkbook(report)), c = unzip(payPrepWorkbook(confidential));
  assert.doesNotMatch(Object.values(g).join(''), /11777|שכר בסיס/);
  assert.match(sheet(c), /רכיבים שחושבו \(הערכה\)/);
  assert.match(sheet(c), /לא נקבע — נדרש בירור/);
  assert.doesNotMatch(sheet(c), /סה״כ לתשלום/);
  assert.ok(numeric(sheet(c), 'E', 8).includes(11777));
});

test('one employee means one sheet and names remain valid and unique', () => {
  const one = { ...report, worker_id: 'w1', workers: [report.workers.find((w) => w.id === 'w1')] };
  const f = unzip(payrollWorkbook(one));
  assert.equal(Object.keys(f).filter((k) => k.startsWith('xl/worksheets/')).length, 1);
  assert.equal(payrollXlsxName(one), 'דוח-שעות-לשכר-2026-11-עובד-א.xlsx');
  const used = new Set(['כל העובדים']);
  const names = ['A/[]*?:B'.repeat(10), 'a [] b'.repeat(10), 'History', 'כל העובדים', 'כל העובדים'].map((n) => uniqueSheetName(n, used));
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 5);
  assert.ok(names.every((n) => n.length <= 31 && !/[\\/:?*\[\]]/.test(n)));
});