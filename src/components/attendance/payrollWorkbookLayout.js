import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';
import { attendanceValues, exportSessions, newestFirst } from './payrollWorkbookAttendance.js';
import { dateCell, clockCell, dur, row, tx, uniqueSheetName } from './payrollWorkbookCells.js';
import { connecteamColumns } from './payrollWorkbookColumns.js';

const allName = 'All Employees', reviewName = 'Payroll Review';
const col = (key, title, width) => ({ key, title, width });
const total = (v, style = S.totalText) => v == null ? { text: '', s: style } : typeof v === 'number' ? { v, s: style } : tx(v, style);
function draftWorker(w, sessions) {
  return !!(w.pending_count || w.hours.active || w.hours.pending || w.hours.unverified || w.legal.unresolved || w.legal.holiday ||
    w.review_weeks.some(({ reasons }) => reasons.some((r) => r !== 'SPECIAL')) ||
    sessions.some((s) => s.nightUnknown || s.yomitUnknown));
}

export function payrollSheets(report, confidential) {
  const workers = report.workers.map((w) => ({ ...w, sessions: exportSessions(w), pay: confidential?.get(w.id) }))
    .filter((w) => report.worker_id || w.sessions.length || w.pay);
  for (const w of workers) w.draft = draftWorker(w, w.sessions) || (w.pay && w.pay.status !== 'Calculated');
  const draft = workers.some((w) => w.draft);
  const optional = (key) => workers.some((w) => w.sessions.some((s) => s.legal[key] > 0));
  const common = connecteamColumns(optional);
  const extra = confidential ? ['Payroll Status', 'Base Pay (ILS)', 'Premiums (ILS)', 'Night Allowance (ILS)', 'Global Overtime (ILS)', 'Calculated Pay (ILS)', 'Total Pay (ILS)', 'Payroll Exceptions']
    .map((title, i) => col(`pay${i}`, title, i === 7 ? 32 : title.length + 2)) : (draft || report.payroll_ready === false) ? [col('pay0', 'Payroll Status', 17)] : [];
  const makeSheet = (name, people, overview) => {
    const cols = [...(overview ? [col('employee', 'Employee Name', 26)] : []), ...common, ...extra];
    const cells = (values, subtotal) => row(...cols.map(({ key, type }) => {
      const v = values[key];
      if (type === 'hours') return dur(v, subtotal ? S.totalDuration : S.duration) || (subtotal ? total(null, S.totalDuration) : null);
      if (type === 'count') return subtotal ? total(v, S.totalNumber) : v;
      if (subtotal) return total(v, /^pay[1-6]$/.test(key) ? S.totalMoney : S.totalText);
      if (key === 'date') return dateCell(v);
      if (key === 'start' || key === 'end') return clockCell(v, values.date);
      return tx(v);
    }));
    const data = people.flatMap((w) => w.sessions.map((s) => ({ s, w }))).sort((a, b) => newestFirst(a.s, b.s));
    return { name, columns: cols.map((c) => c.width), printRows: 1, filterRows: data.length + 1, draft: (!confidential && report.payroll_ready === false) || people.some((w) => w.draft), rows: [
      row(...cols.map((c) => tx(c.title, c.style || S.header))),
      ...data.map(({ s, w }) => cells({ ...attendanceValues([s], s), employee: w.full_name })),
      ...people.map((w) => cells({ ...attendanceValues(w.sessions), employee: w.full_name, date: 'Monthly Total',
        ...w.pay?.cells, pay0: w.draft || (!confidential && report.payroll_ready === false) ? 'DRAFT' : w.pay?.status }, true)),
    ] };
  };
  const used = new Set(report.worker_id ? [] : [allName.toLowerCase(), ...(confidential ? [reviewName.toLowerCase()] : [])]);
  const sheets = workers.map((w) => makeSheet(uniqueSheetName(w.full_name, used), [w], false));
  return report.worker_id ? sheets : [makeSheet(allName, workers, true), ...sheets];
}