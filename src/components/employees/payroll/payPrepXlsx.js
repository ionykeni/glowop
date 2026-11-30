// Confidential payroll timesheet (payroll allowlist only). Workbook = "All Employees" + one identical sheet per
// employee. Each block: sessions → Monthly Total → SALARY CALCULATION → SUGGESTED SALARY → historical comparison → REVIEW.
import { buildXlsx } from '../../../lib/xlsxWriter.js';
import { payrollXlsxName } from '../../attendance/payrollXlsx.js';
import { uniqueSheetName } from '../../attendance/payrollWorkbookCells.js';
import { TIMESHEET_COLUMNS, employeeBlock, timesheetHeader } from './timesheetBlock.js';

const byName = new Intl.Collator(['he', 'en'], { sensitivity: 'base', numeric: true });
const relevant = (w, p) => w.days.length || w.pending_count || w.konan_duties?.length || p.lines.length;
export const payPrepXlsxName = ({ report, pay }) => payrollXlsxName(report, 'Confidential-Payroll', pay.some((p) =>
  p.total_pay == null && report.workers.some((w) => w.id === p.worker_profile_id && (report.worker_id || relevant(w, p)))));

function sheet(name, people) {
  const rows = [timesheetHeader()];
  for (const { w, p } of people) rows.push(...employeeBlock(w, p, rows.length + 1));
  return { name, columns: TIMESHEET_COLUMNS.map(([, width]) => width), rows, printRows: 1, printArea: true, freezeCols: 1,
    draft: people.some(({ p }) => p.total_pay == null) };
}

export function payPrepWorkbook({ report, pay }) {
  const byId = new Map(pay.map((p) => [p.worker_profile_id, p]));
  const people = report.workers.map((w) => ({ w, p: byId.get(w.id) })).filter(({ w, p }) => p && (report.worker_id || relevant(w, p)))
    .sort((a, b) => byName.compare(a.w.full_name, b.w.full_name) || a.w.id.localeCompare(b.w.id));
  const used = new Set(report.worker_id ? [] : ['all employees']);
  const sheets = people.map((x) => sheet(uniqueSheetName(x.w.full_name, used), [x]));
  return buildXlsx(report.worker_id ? sheets : [sheet('All Employees', people), ...sheets]);
}