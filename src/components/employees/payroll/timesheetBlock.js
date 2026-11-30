// One employee block of the confidential timesheet: one row per verified session (newest first), a row for each
// published Konan duty without attendance, the Monthly Total (live SUM formulas), then the salary calculation.
import { XLSX_STYLE as S } from '../../../lib/xlsxWriter.js';
import { exportSessions } from '../../attendance/payrollWorkbookAttendance.js';
import { clockCell, dateCell, dur, tx } from '../../attendance/payrollWorkbookCells.js';
import { salaryRows } from './salaryBlock.js';
import { WEEKDAY } from './salaryLabels.js';

export const TIMESHEET_COLUMNS = [['Employee', 24], ['Date', 12], ['Day', 9], ['In', 11], ['Out', 15], ['Shift Hours', 12], ['Daily Hours', 12],
  ['YOMIT', 8], ['NIGHT', 8], ['SHABBAT', 9], ['Normal Hours', 13], ['OT 125%', 10], ['OT 150%', 10], ['Weekly Rest Hours', 13],
  ['Rest OT 175%', 12], ['Rest OT 200%', 12], ['Notes / Review', 46]];
const HEAD_STYLE = { YOMIT: S.headerYomit, NIGHT: S.headerNight, SHABBAT: S.headerRest, 'OT 125%': S.headerOvertime, 'OT 150%': S.headerOvertime,
  'Weekly Rest Hours': S.headerRest, 'Rest OT 175%': S.headerOvertime, 'Rest OT 200%': S.headerOvertime };
export const timesheetHeader = () => ({ cells: TIMESHEET_COLUMNS.map(([t]) => tx(t, HEAD_STYLE[t] || S.header)) });
const CLASS = ['regular', 'overtime125', 'overtime150', 'weekly_rest', 'weekly_rest_ot175', 'weekly_rest_ot200'];
const day = (date) => tx(WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()]);

function sessionCells(w, s) {
  const ids = w.workday || {}, pendingClass = s.legal.unresolved > 0 || s.legal.holiday > 0;
  const notes = [ids.continuation_ids?.includes(s.id) && 'Continues previous shift after midnight', s.employee_note && `Employee: ${s.employee_note}`,
    s.manager_note && `Manager: ${s.manager_note}`, pendingClass && 'Classification PENDING'].filter(Boolean).join(' · ');
  return [tx(w.full_name), dateCell(s.date), day(s.date), clockCell(s.start_at, s.date), clockCell(s.end_at, s.date), dur(s.ms), dur(s.daily),
    Number(!!ids.yomit_ids?.includes(s.id)), Number(!!ids.night_ids?.includes(s.id)), Number(!!ids.shabbat_ids?.includes(s.id)),
    ...CLASS.map((k) => (pendingClass ? tx('PENDING', S.pending) : dur(s.legal[k] || 0))), tx(notes)];
}
const orphanCells = (w, date) => [tx(w.full_name), dateCell(date), day(date), null, null, null, null, 0, 1, 0, ...CLASS.map(() => null),
  tx('Konan duty from the published schedule; no attendance record')];

function totalCells(w, first, last, values) {
  const sum = (col, v, s) => (last >= first ? { f: `SUM(${col}${first}:${col}${last})`, v, s } : { v: 0, s });
  const pendingClass = w.legal.unresolved > 0 || w.legal.holiday > 0;
  return [tx(w.full_name, S.totalText), tx('Monthly Total', S.totalText), null, null, null, sum('F', values.ms, S.totalDuration), null,
    sum('H', values.yomit, S.totalNumber), sum('I', values.night, S.totalNumber), sum('J', values.shabbat, S.totalNumber),
    ...CLASS.map((k, i) => (pendingClass ? tx('PENDING', S.totalPending) : sum('KLMNOP'[i], w.legal[k] / 86_400_000, S.totalDuration))),
    tx(pendingClass ? 'Hour classification PENDING: overtime / weekly-rest rules not set in employment terms' : '', S.totalText)];
}

export function employeeBlock(w, p, at) {
  const sessions = exportSessions(w);
  const items = [...sessions.map((s) => ({ key: Date.parse(s.start_at), cells: sessionCells(w, s) })),
    ...(w.konan_orphans || []).map((d) => ({ key: Date.parse(`${d}T20:00:00Z`), cells: orphanCells(w, d) }))].sort((a, b) => b.key - a.key);
  const rows = items.map((it, i) => ({ cells: it.cells, band: i ? 'body' : 'first', zebra: i % 2 === 1 }));
  const first = at, last = at + rows.length - 1;
  const values = { ms: sessions.reduce((n, s) => n + s.ms, 0) / 86_400_000, yomit: w.workday?.yomit_ids?.length || 0,
    night: w.konan_count || 0, shabbat: w.workday?.shabbat_ids?.length || 0 };
  rows.push({ cells: totalCells(w, first, last, values), band: rows.length ? 'total' : 'solo' });
  rows.push(...salaryRows(w, p, at + rows.length));
  rows.push({ cells: [] });
  return rows;
}