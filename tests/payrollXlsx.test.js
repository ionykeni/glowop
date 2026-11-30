// Run: node --test tests/payrollXlsx.test.js (writes only synthetic workbooks to /tmp).
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { payrollWorkbook, payrollXlsxName } from '../src/components/attendance/payrollXlsx.js';
import { clockCell, uniqueSheetName } from '../src/components/attendance/payrollWorkbookCells.js';
import { exportSessions } from '../src/components/attendance/payrollWorkbookAttendance.js';
import { attachPayrollExportIndicators } from '../base44/shared/payrollExportIndicators.js';
import { buildPayrollHoursReport } from '../base44/shared/payrollHoursReport.js';
import { preparePay, teamSubtotals } from '../base44/shared/payrollPay.js';
import { payPrepWorkbook } from '../src/components/employees/payroll/payPrepXlsx.js';
import { payrollRange } from '../base44/shared/payrollHoursCalendar.js';

const H = 3_600_000, DAY = 86_400_000, month = '2026-11', range = payrollRange(month);
const profiles = [{ id: 'w1', full_name: 'עובד א', default_team: 'OPERATIONS' }, { id: 'w2', full_name: 'עובד ב', default_team: 'HOUSEKEEPING' }, { id: 'w3', full_name: 'ללא פעילות' }, { id: 'w4', full_name: 'איתי אליאס' }];
const rec = (id, worker, start, end, extra = {}) => ({ id, worker_profile_id: worker, status: 'CLOSED', effective_start_at: `2026-11-${start}Z`, effective_end_at: `2026-11-${end}Z`, ...extra });
const records = [rec('a', 'w1', '08T06:00:00.123', '08T07:30:00.623', { is_corrected: true, clock_in_at: '2026-11-08T05:00:00Z' }),
  rec('it1', 'w4', '27T06:35:00', '27T15:35:00', { is_corrected: true }), rec('it2', 'w4', '28T06:35:00', '28T15:35:00'),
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
const rows = (xml) => [...xml.matchAll(/<row .*?<\/row>/gs)].map(([r]) => r);

function value(xml, col) {
  const match = xml.match(new RegExp(`<c r="${col}\\d+"[^>]*><v>([^<]+)</v>`));
  return match ? Number(match[1]) : null;
}
const colIndex = (i) => i < 26 ? String.fromCharCode(65 + i) : `A${colIndex(i - 26)}`;
const headers = (xml) => [...rows(xml)[0].matchAll(/<t[^>]*>([^<]+)<\/t>/g)].map((m) => m[1]);
const valueBy = (xml, r, title) => { const i = headers(xml).indexOf(title); assert.ok(i >= 0, title); return value(r, colIndex(i)); };

test('actual workbooks open as compact English LTR tables, with filter limited to session rows', () => {
  for (const [name, bytes] of [['attendance', payrollWorkbook(report)], ['confidential', payPrepWorkbook(confidential)]]) {
    writeFileSync(`/tmp/glow-payroll-${name}.xlsx`, bytes);
    const f = unzip(bytes);
    assert.match(f['xl/workbook.xml'], /name="All Employees"/);
    for (const p of profiles.filter((p) => p.id !== 'w3')) assert.ok(f['xl/workbook.xml'].includes(`name="${p.full_name}"`));
    assert.doesNotMatch(f['xl/workbook.xml'], /name="ללא פעילות"/);
    for (const [path, xml] of Object.entries(f).filter(([path]) => path.startsWith('xl/worksheets/'))) {
      assert.match(xml, /rightToLeft="0"/);
      assert.match(xml, /ySplit="1"/);
      assert.ok(rows(xml).every((r) => r.includes('ht="19"')), path);
      assert.doesNotMatch(xml, /mergeCells|rightToLeft="1"|<f[ >]/);
    }
    const overview = sheet(f), head = headers(overview);
    assert.deepEqual(head.slice(0, 18), ['Employee Name', 'Start Date', 'In', 'Out', 'Shift Hours', 'Daily Total Hours', 'YOMIT', 'NIGHT', 'SHABBAT', 'Total Paid Hours', 'Total Regular Hours', 'Overtime x1.25', 'Overtime x1.5', 'Overtime x2.0', 'Total Overtime', 'Base Rate Hours', 'Employee Notes', 'Manager Notes']);
    assert.match(overview, /autoFilter ref="A1:[A-Z]+12"/);
    assert.equal(rows(overview).length, 12);
    const body = rows(overview).slice(1), sessions = body.filter((r) => !r.includes('Monthly Total')), totals = body.filter((r) => r.includes('Monthly Total'));
    assert.equal(sessions.length, 8);
    assert.equal(minutes(sessions.map((r) => value(r, 'E'))), report.team.hours.verified);
    assert.equal(minutes(totals.map((r) => value(r, 'E'))), report.team.hours.verified);
    assert.ok(totals.every((r) => r.includes('Monthly Total')));
    assert.match(overview, /=2\+2\nתיקון בדיקה/);
    assert.doesNotMatch(overview, /כניסה מקורית|ממתינה לאישור|בקשה לדוגמה/);
    assert.match(f['xl/styles.xml'], /\[h\]:mm/);
    assert.match(f['xl/styles.xml'], /FFEAE3F5/);
    assert.doesNotMatch(f['xl/styles.xml'], /AM\/PM|wrapText/);
  }
});

const textOf = (r, col) => r.match(new RegExp(`<c r="${col}\\d+"[^>]*><is><t[^>]*>([^<]*)</t>`))?.[1];
const styleOf = (r, col) => Number(r.match(new RegExp(`<c r="${col}\\d+" s="(\\d+)"`))?.[1]);
const borderOf = (f, s) => Number([...f['xl/styles.xml'].split('<cellXfs')[1].matchAll(/borderId="(\d+)"/g)][s][1]);

test('All Employees: A→Z blocks, newest first, one total right after each employee, separators, no leaks', () => {
  for (const [kind, bytes] of [['general', payrollWorkbook(report)], ['confidential', payPrepWorkbook(confidential)]]) {
    writeFileSync(`/tmp/glow-grouped-${kind}.xlsx`, bytes);
    const f = unzip(bytes), all = rows(sheet(f)).slice(1);
    const blocks = [];
    for (const r of all) {
      const name = textOf(r, 'A');
      if (!blocks.length || blocks.at(-1).closed) blocks.push({ name, sessions: [], closed: false });
      const b = blocks.at(-1);
      assert.equal(name, b.name, `${kind}: rows of one employee are consecutive`);
      if (r.includes('Monthly Total')) { b.total = r; b.closed = true; } else b.sessions.push(r);
    }
    const names = blocks.map((b) => b.name);
    assert.deepEqual(names, [...names].sort(new Intl.Collator(['he', 'en'], { sensitivity: 'base', numeric: true }).compare));
    assert.equal(new Set(names).size, names.length, 'exactly one block and one Monthly Total per employee');
    const perWorker = Object.fromEntries(report.workers.map((w) => [w.full_name, w]));
    let count = 0;
    for (const b of blocks) {
      const dates = b.sessions.map((r) => value(r, 'B') + value(r, 'C'));
      assert.deepEqual(dates, [...dates].sort((x, y) => y - x), 'newest first');
      assert.equal(minutes(b.sessions.map((r) => value(r, 'E'))), perWorker[b.name].hours.verified);
      assert.equal(Math.round(value(b.total, 'E') * DAY), perWorker[b.name].hours.verified, 'subtotal matches its own sessions');
      assert.equal(borderOf(f, styleOf(b.sessions[0], 'A')), 2, 'first session row has the stronger top line');
      for (const r of b.sessions.slice(1)) assert.equal(borderOf(f, styleOf(r, 'A')), 1);
      assert.equal(borderOf(f, styleOf(b.total, 'A')), 3, 'separator under the Monthly Total');
      assert.ok(b.total.includes('<b/>') || styleOf(b.total, 'A') % 15 === 6, 'bold light-gray total');
      count += b.sessions.length;
    }
    const verifiedIds = report.workers.flatMap((w) => exportSessions(w).map((s) => s.id));
    assert.equal(new Set(verifiedIds).size, verifiedIds.length);
    assert.equal(count, verifiedIds.length, 'every verified session appears exactly once');
    if (kind === 'general') assert.doesNotMatch(Object.values(f).join(''), /11777|ILS/);
    else assert.equal(valueBy(sheet(f), blocks.find((b) => b.name === 'עובד א').total, 'Base Pay (ILS)'), 11777);
  }
});

test('two approved shifts produce two rows newest first and exactly one 18-hour subtotal', () => {
  const one = { ...report, worker_id: 'w4', workers: report.workers.filter((w) => w.id === 'w4') };
  const xml = sheet(unzip(payrollWorkbook(one))), [, first, second, total] = rows(xml);
  assert.equal(rows(xml).length, 4);
  assert.ok(value(first, 'A') > value(second, 'A'));
  assert.deepEqual([first, second, total].map((r) => value(r, 'D') * 24), [9, 9, 18]);
  assert.equal(value(first, 'B'), (8 * 60 + 35) / 1440);
  assert.equal(value(first, 'C'), (17 * 60 + 35) / 1440);
  assert.equal(value(first, 'J'), null);
  assert.match(total, /DRAFT/);
});

test('overnight is one row, daily totals are written once and durations retain milliseconds', () => {
  const w = report.workers.find((p) => p.id === 'w1');
  const xml = sheet(unzip(payrollWorkbook({ ...report, worker_id: w.id, workers: [w] })));
  const [, overnight, latest, earliest, total] = rows(xml);
  assert.equal(rows(xml).length, 5);
  assert.equal(value(overnight, 'D') * 24, 7);
  assert.match(overnight, /r="C2" s="4"/);
  assert.equal(Math.round(value(latest, 'E') * DAY), 12_000_500);
  assert.equal(value(earliest, 'E'), null);
  assert.equal(value(earliest, 'D'), 5_400_500 / DAY);
  assert.equal(value(latest, 'D'), 6_600_000 / DAY);
  assert.ok(Math.abs(value(latest, 'D') * 24 - 110 / 60) < 1e-12);
  assert.equal(5_400_000 / DAY * 24, 1.5);
  assert.equal(4_500_000 / DAY * 24, 1.25);
  assert.equal(Math.round(value(total, 'D') * DAY), w.hours.verified);
  assert.equal(clockCell('2026-11-08T06:00:00.123Z', '2026-11-08').v, (8 * H + 123) / DAY);
  const over24 = rows(sheet(unzip(payrollWorkbook({ ...report, worker_id: 'w2', workers: report.workers.filter((w) => w.id === 'w2') })))).at(-1);
  assert.ok(Math.abs(value(over24, 'D') * 24 - 38) < 1e-12);
  assert.match(over24, /r="D5" s="5"/);
});

test('month-boundary session keeps the true date and clocks, while counting only the in-month share', () => {
  const crossing = { id: 'border', worker_profile_id: 'w1', status: 'CLOSED', effective_start_at: '2026-10-31T21:00:00Z', effective_end_at: '2026-11-01T01:00:00Z' };
  const w = buildPayrollHoursReport({ records: [crossing], requests: [], arrangements: [], profiles: profiles.slice(0, 1), range, now: Date.parse(generated_at) }).workers[0];
  const xml = sheet(unzip(payrollWorkbook({ ...report, worker_id: w.id, workers: [w] })));
  assert.equal(rows(xml).length, 3);
  const [, session, total] = rows(xml);
  assert.equal(value(session, 'A'), (Date.UTC(2026, 9, 31) - Date.UTC(1899, 11, 30)) / DAY);
  assert.equal(value(session, 'D') * 24, 3);
  assert.equal(value(total, 'D') * 24, 3);
  assert.ok(value(session, 'C') > value(session, 'A') + 1);
});

test('reviewed classifications and contractual NIGHT flow into numeric columns without exposing rates', () => {
  const reviewed = { worker_profile_id: 'w1', effective_from: '2026-11-01', effective_through: '2026-11-30', review_reference: 'Synthetic', rule: 'IL_SECTION_16_SUN_SAT', inputs_verified: true, weekly_regular_minutes: 2520,
    daily_limits: ['15','16'].map((d) => ({ date: `2026-11-${d}`, regular_minutes: 360 })), special_windows: [{ kind: 'weekly_rest', start_at: '2026-11-16T14:00:00Z', end_at: '2026-11-16T22:00:00Z' }] };
  const w = buildPayrollHoursReport({ records: [rec('o', 'w1', '15T09:00:00', '15T18:00:00'), rec('rest', 'w1', '16T09:00:00', '16T18:00:00', { konan_duty: true })], requests: [], arrangements: [reviewed], profiles: profiles.slice(0, 1), range, now: Date.parse(generated_at) }).workers[0];
  attachPayrollExportIndicators([w], [{ worker_profile_id: 'w1', effective_from: '2026-11-01', compensation_type: 'DAILY', daily_wage: 605.23, night_shift_allowance: 253.21 }], range);
  const xml = sheet(unzip(payrollWorkbook({ ...report, worker_id: 'w1', workers: [w] })));
  const [, rest, ordinary] = rows(xml);
  for (const [r, title, h] of [[rest, 'Overtime x1.75', 2], [rest, 'Overtime x2.0', 1], [ordinary, 'Overtime x1.25', 2], [ordinary, 'Overtime x1.5', 1], [rest, 'Weekly Rest x1.5', 1]]) assert.equal(valueBy(xml, r, title) * 24, h);
  assert.equal(valueBy(xml, rest, 'SHABBAT'), 1);
  assert.equal(valueBy(xml, ordinary, 'SHABBAT'), 0);
  assert.equal(valueBy(xml, rest, 'NIGHT'), 1);
  assert.equal(valueBy(xml, ordinary, 'NIGHT'), 0);
  assert.equal(valueBy(xml, rest, 'YOMIT'), null);
  assert.equal(valueBy(xml, rest, 'Total Paid Hours'), null);
  assert.doesNotMatch(JSON.stringify(w), /605\.23|253\.21/);
});

test('salary never enters general workbook; confidential estimates and exception summary are separate', () => {
  const g = unzip(payrollWorkbook(report)), c = unzip(payPrepWorkbook(confidential));
  assert.doesNotMatch(Object.values(g).join(''), /11777|Base Pay \(ILS\)/);
  const xml = sheet(c), subtotal = rows(xml).find((r) => r.includes('עובד א') && r.includes('Monthly Total'));
  assert.equal(valueBy(xml, subtotal, 'Base Pay (ILS)'), 11777);
  assert.equal(valueBy(xml, subtotal, 'Total Pay (ILS)'), null);
  assert.match(subtotal, /DRAFT/);
  assert.match(c['xl/workbook.xml'], /Payroll Review/);
  assert.match(sheet(c, 5), /Affected Hours/);
  const one = payPrepWorkbook({ ...confidential, report: { ...report, worker_id: 'w1', workers: report.workers.filter((w) => w.id === 'w1') } });
  // One employee sheet plus its compact Pay Calculation breakdown.
  assert.equal(Object.keys(unzip(one)).filter((k) => k.startsWith('xl/worksheets/')).length, 2);
  assert.match(unzip(one)['xl/workbook.xml'], /Pay Calculation/);
});

test('NIGHT reconciles with confirmed konan duties: two sessions in one duty give 1, subtotal equals duties', () => {
  const recs = [rec('k1', 'w1', '03T19:00:00', '03T23:00:00', { konan_duty: true }), rec('k1b', 'w1', '04T01:00:00', '04T04:00:00', { konan_duty: true }),
    rec('k2', 'w1', '05T19:00:00', '06T04:00:00', { konan_duty: true }), rec('n', 'w1', '07T19:00:00', '08T04:00:00')];
  const w = buildPayrollHoursReport({ records: recs, requests: [], arrangements: [], profiles: profiles.slice(0, 1), range, now: Date.parse(generated_at) }).workers[0];
  attachPayrollExportIndicators([w], [], range);
  const xml = sheet(unzip(payrollWorkbook({ ...report, worker_id: 'w1', workers: [w] })));
  const all = rows(xml), sessions = all.slice(1, -1);
  assert.equal(sessions.reduce((n, r) => n + valueBy(xml, r, 'NIGHT'), 0), 2);
  assert.equal(valueBy(xml, all.at(-1), 'NIGHT'), 2);
  assert.equal(preparePay(w, [{ id: 'a', status: 'ACTIVE', worker_profile_id: 'w1', effective_from: '2026-10-01', compensation_type: 'HOURLY', hourly_wage: 40, night_shift_allowance: 250 }], range, 'OPERATIONS').night_allowance, 500);
});

test('one employee means one sheet and names remain valid and unique', () => {
  const one = { ...report, worker_id: 'w1', workers: [report.workers.find((w) => w.id === 'w1')] };
  const f = unzip(payrollWorkbook(one));
  assert.equal(Object.keys(f).filter((k) => k.startsWith('xl/worksheets/')).length, 1);
  assert.equal(payrollXlsxName(one), 'Attendance-DRAFT-2026-11-עובד-א.xlsx');
  const used = new Set(['all employees']);
  const names = ['A/[]*?:B'.repeat(10), 'a [] b'.repeat(10), 'History', 'כל העובדים', 'כל העובדים'].map((n) => uniqueSheetName(n, used));
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 5);
  assert.ok(names.every((n) => n.length <= 31 && !/[\\/:?*\[\]]/.test(n)));
});