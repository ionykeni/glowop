// Only the confidential export receives effective-dated monetary results from the authorized server action.
import { buildXlsx, XLSX_STYLE as S } from '../../../lib/xlsxWriter.js';
import { payrollSheets } from '../../attendance/payrollWorkbookLayout.js';
import { payrollXlsxName } from '../../attendance/payrollXlsx.js';
import { dur, row, tx } from '../../attendance/payrollWorkbookCells.js';
import { payrollExceptions } from './payPrepWorkbookExceptions.js';
import { MATH_EN } from './payMathLabels.js';

const has = (p, key) => p.lines.some((l) => l[key] != null);
const sum = (p, key) => p.lines.reduce((n, l) => n + (l[key] || 0), 0);
const summary = (p, details) => {
  const base = has(p, 'base_pay') ? sum(p, 'base_pay') : null;
  const premium = p.lines.some((l) => l.premium_components?.length) ? sum(p, 'premium_pay') : null;
  const night = p.lines.some((l) => l.night_rate != null && l.night_allowance != null) ? sum(p, 'night_allowance') : null;
  const shabbat = p.lines.some((l) => l.shabbat_rate != null) ? sum(p, 'shabbat_allowance') : null;
  const global = has(p, 'global_overtime_pay') ? sum(p, 'global_overtime_pay') : null;
  const estimate = [base, premium, night, shabbat, global].some((v) => v != null) ? p.calculated_pay : null;
  return { status: p.total_pay == null ? 'DRAFT' : 'Calculated', cells: { pay1: base, pay2: premium, pay3: night, pay4: shabbat, pay5: global, pay6: estimate, pay7: p.total_pay,
    pay8: [...new Set(details.map((d) => d.issue))].join('; ') } };
};
const relevant = (w, p) => w.days.length || w.pending_count || p.lines.some((l) => l.compensation_type.startsWith('MONTHLY'));
export const payPrepXlsxName = ({ report, pay }) => payrollXlsxName(report, 'Confidential-Payroll', pay.some((p) =>
  p.total_pay == null && report.workers.some((w) => w.id === p.worker_profile_id && (report.worker_id || relevant(w, p)))));

// One numeric row per priced component, written like the payroll workbook formulas (Quantity × Rate × Factor = Amount).
const calcRows = (p) => p.math.map((m) => row(p.full_name, m.effective_from, MATH_EN[m.code] || m.code, m.qty ?? null,
  m.divisor ?? m.of ?? null, m.salary ?? m.rate ?? null, m.factor ?? null, m.amount));

export function payPrepWorkbook({ report, pay }) {
  const summaries = new Map(), byId = new Map(pay.map((p) => [p.worker_profile_id, p]));
  const included = [];
  const details = report.workers.flatMap((w) => {
    const p = byId.get(w.id);
    if (!p || (!report.worker_id && !relevant(w, p))) return [];
    included.push(p);
    const issues = payrollExceptions(w, p);
    summaries.set(w.id, summary(p, issues));
    return issues.map(({ issue, week, ms }) => row(w.full_name, week || null, issue, dur(ms)));
  });
  const sheets = payrollSheets(report, summaries);
  if (!report.worker_id && details.length) sheets.push({ name: 'Payroll Review', columns: [26, 14, 60, 18], printRows: 1, draft: true,
    filterRows: details.length + 1, rows: [row(...['Employee Name', 'Week Starting', 'Payroll Exception', 'Affected Hours'].map((v) => tx(v, S.header))), ...details] });
  const calc = included.sort((a, b) => a.full_name.localeCompare(b.full_name, 'he')).flatMap((p) => [...calcRows(p),
    row(p.full_name, null, p.total_pay == null ? 'Calculated subtotal (draft)' : 'Total pay', null, null, null, null, p.calculated_pay)]);
  if (calc.length) sheets.push({ name: 'Pay Calculation', columns: [26, 14, 34, 12, 12, 14, 10, 16], printRows: 1, filterRows: calc.length + 1,
    rows: [row(...['Employee Name', 'Effective From', 'Component', 'Quantity', 'Divisor / Days', 'Rate (ILS)', 'Factor', 'Amount (ILS)'].map((v) => tx(v, S.header))), ...calc] });
  return buildXlsx(sheets);
}