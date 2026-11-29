// Confidential payload only. The shared attendance workbook never reads monetary fields.
import { buildXlsx, XLSX_STYLE as S } from '../../../lib/xlsxWriter.js';
import { COMPENSATION_LABELS } from '../../../lib/employmentLabels.js';
import { payrollSheets } from '../../attendance/payrollWorkbookLayout.js';
import { dur, line, metric } from '../../attendance/payrollWorkbookCells.js';
import { PAYROLL_LEGAL } from '../../attendance/payrollPresentation.js';
import { PAY_FLAGS } from './payPrepLabels.js';

const money = (v) => v == null ? null : { v, s: S.money };
const priced = (label, v) => metric(`${label} (₪)`, money(v), S.note);
function amounts(p) {
  return [priced('רכיבים שחושבו (הערכה)', p.calculated_pay || null), p.total_pay == null
    ? line('לא נקבע — נדרש בירור', S.review) : priced('סה״כ לתשלום', p.total_pay)];
}

function employeePay(p) {
  if (!p) return [];
  const rows = p.lines.flatMap((l) => [line(`${COMPENSATION_LABELS[l.compensation_type]} · ${l.effective_from || ''}${l.effective_through ? ` עד ${l.effective_through}` : ''}`),
    ...(l.base_rate != null ? [priced(l.compensation_type === 'DAILY' ? 'תעריף חוזי ליום מזכה' : 'תעריף לשעת בסיס', l.base_rate)] : []),
    ...(l.base_hours_ms ? [metric('שעות שתומחרו בבסיס', dur(l.base_hours_ms), S.note)] : []),
    ...(l.base_pay != null && l.base_pay !== 0 ? [priced('שכר בסיס', l.base_pay)] : []),
    ...(l.global_overtime_pay ? [priced('רכיב שעות נוספות גלובלי', l.global_overtime_pay)] : []),
    ...(l.premium_components || []).map((c) => metric(`${PAYROLL_LEGAL[c.key]} · תוספת (₪)`, money(c.amount), S.note, `${c.factor} × ₪${c.rate} × שעות`)),
    ...(l.compensation_type === 'DAILY' && l.days ? [metric('YOMIT · ימי התחלה לבדיקה (לא לתשלום)', l.days, S.review)] : []),
    ...(l.night_shifts ? [metric('NIGHT · משמרות מזכות', l.night_shifts, S.note), priced('תעריף תוספת לילה למשמרת', l.night_rate), priced('תוספת לילה חוזית', l.night_allowance)] : [])]);
  const unpriced = p.unpriced || [];
  return [line('הכנת שכר · רכיבים לפי תקופת תחולה', S.section), ...rows, ...amounts(p),
    ...unpriced.flatMap((u) => [line(`לא תומחר: ${PAY_FLAGS[u.code] || u.code}`, S.review), ...(u.ms ? [metric('משך שלא תומחר', dur(u.ms), S.review)] : [])]),
    ...p.flags.filter((f) => !unpriced.some((u) => u.code === f)).map((f) => line(PAY_FLAGS[f] || f, S.review))];
}

export function payPrepWorkbook({ report, pay, teams }, label) {
  const byId = new Map(pay.map((p) => [p.worker_profile_id, p]));
  const totals = { calculated_pay: pay.reduce((n, p) => n + p.calculated_pay, 0),
    total_pay: pay.length && pay.every((p) => p.total_pay != null) ? pay.reduce((n, p) => n + p.total_pay, 0) : null };
  return buildXlsx(payrollSheets(report, label, { teams, includeWorker: (w) => byId.get(w.id)?.lines.some((l) => l.compensation_type.startsWith('MONTHLY')),
    employeeRows: (w) => employeePay(byId.get(w.id)), totalRows: (t) => t === null ? [] : amounts(t || totals) }));
}