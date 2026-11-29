// Only the confidential export receives effective-dated monetary results from the authorized server action.
import { buildXlsx, XLSX_STYLE as S } from '../../../lib/xlsxWriter.js';
import { payrollSheets } from '../../attendance/payrollWorkbookLayout.js';
import { payrollXlsxName } from '../../attendance/payrollXlsx.js';
import { dur, row, tx } from '../../attendance/payrollWorkbookCells.js';
import { payrollExceptions } from './payPrepWorkbookExceptions.js';

const has = (p, key) => p.lines.some((l) => l[key] != null);
const sum = (p, key) => p.lines.reduce((n, l) => n + (l[key] || 0), 0);
const summary = (p, details) => {
  const base = has(p, 'base_pay') ? sum(p, 'base_pay') : null;
  const premium = p.lines.some((l) => l.premium_components?.length) ? sum(p, 'premium_pay') : null;
  const night = p.lines.some((l) => l.night_rate != null && l.night_allowance != null) ? sum(p, 'night_allowance') : null;
  const global = has(p, 'global_overtime_pay') ? sum(p, 'global_overtime_pay') : null;
  const estimate = base != null || premium != null || night != null || global != null ? p.calculated_pay : null;
  return { status: p.total_pay == null ? 'DRAFT' : 'Calculated', cells: { pay1: base, pay2: premium, pay3: night, pay4: global, pay5: estimate, pay6: p.total_pay,
    pay7: [...new Set(details.map((d) => d.issue))].join('; ') } };
};
const relevant = (w, p) => w.days.length || w.pending_count || p.lines.some((l) => l.compensation_type.startsWith('MONTHLY'));
export const payPrepXlsxName = ({ report, pay }) => payrollXlsxName(report, 'Confidential-Payroll', pay.some((p) =>
  p.total_pay == null && report.workers.some((w) => w.id === p.worker_profile_id && (report.worker_id || relevant(w, p)))));

export function payPrepWorkbook({ report, pay }) {
  const summaries = new Map(), byId = new Map(pay.map((p) => [p.worker_profile_id, p]));
  const details = report.workers.flatMap((w) => {
    const p = byId.get(w.id);
    if (!p || (!report.worker_id && !relevant(w, p))) return [];
    const issues = payrollExceptions(w, p);
    summaries.set(w.id, summary(p, issues));
    return issues.map(({ issue, week, ms }) => row(w.full_name, week || null, issue, dur(ms)));
  });
  const sheets = payrollSheets(report, summaries);
  if (!report.worker_id && details.length) sheets.push({ name: 'Payroll Review', columns: [26, 14, 60, 18], printRows: 1, draft: true,
    filterRows: details.length + 1, rows: [row(...['Employee Name', 'Week Starting', 'Payroll Exception', 'Affected Hours'].map((v) => tx(v, S.header))), ...details] });
  return buildXlsx(sheets);
}