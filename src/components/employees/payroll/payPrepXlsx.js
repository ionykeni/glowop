// Confidential payroll-preparation workbook (employment managers only). Same two-sheet structure as the
// general export, with pay columns appended to the summary and team subtotals. Values copied from the server; no recalculation.
import { buildXlsx, XLSX_STYLE as S } from "../../../lib/xlsxWriter.js";
import { COMPENSATION_LABELS } from "../../../lib/employmentLabels.js";
import { WORKER_TEAMS } from "../../../lib/workScheduleConfig.js";
import { detailSheet, summaryColumns, summaryRow, LEGAL_KEYS, SUMMARY_COLUMNS } from "../../attendance/payrollXlsx.js";
import { NO_TOTAL, PAY_FLAGS, unpricedText } from "./payPrepLabels.js";

export const PAY_COLUMNS = ["צוות", "משמרות יומיות שנספרו", "משמרות לילה מזכות", "תוספת לילה חוזית", "שכר בסיס", "תוספות (שעות נוספות / מנוחה)",
  "רכיבים שחושבו (הערכה)", "סה״כ (רק ללא חוסרים)", "לא תומחר", "מצב", "חוסרים לבדיקה"];
const teamName = (id) => WORKER_TEAMS.find((t) => t.id === id)?.label || "אחר";
const m = (v, total) => (v == null ? null : { v, s: total ? S.totalMoney : S.money });

function payCells(p, total = false) {
  return [teamName(p.team), p.daily_shifts, p.night_shifts == null ? "לא נספר" : p.night_shifts, m(p.night_allowance, total),
    m(p.base_pay, total), m(p.premium_pay, total), m(p.calculated_pay, total), p.total_pay == null ? NO_TOTAL : m(p.total_pay, total),
    unpricedText(p.unpriced), p.complete ? "ללא חוסרים ידועים – לבדיקת חשב שכר" : "טיוטה – נדרש בירור", p.flags.map((f) => PAY_FLAGS[f] || f).join(" | ")];
}

function teamTotal(rows, team) {
  const acc = { hours: { verified: 0, active: 0, unverified: 0, pending: 0 }, legal: Object.fromEntries(LEGAL_KEYS.map((k) => [k, 0])), pending_count: 0, worked_days: 0,
    team, daily_shifts: 0, night_shifts: 0, night_allowance: 0, base_pay: 0, premium_pay: 0, calculated_pay: 0, complete: true, flags: [], unpriced: [] };
  for (const { w, p } of rows) {
    for (const k of Object.keys(acc.hours)) acc.hours[k] += w.hours[k];
    for (const k of LEGAL_KEYS) acc.legal[k] += w.legal[k];
    acc.pending_count += w.pending_count; acc.worked_days += w.worked_days;
    for (const k of ["daily_shifts", "night_shifts", "night_allowance", "base_pay", "premium_pay", "calculated_pay"]) acc[k] += p[k] || 0;
    acc.complete &&= p.complete;
  }
  return { ...acc, total_pay: acc.complete ? acc.calculated_pay : null };
}

export function payPrepWorkbook({ report, pay }, label) {
  const byId = new Map(pay.map((p) => [p.worker_profile_id, p]));
  const rows = report.workers.map((w) => ({ w, p: byId.get(w.id) }));
  const comp = (p) => [...new Set(p.lines.map((l) => COMPENSATION_LABELS[l.compensation_type]))].join(" / ") || "לא הוגדר";
  const summary = rows.map(({ w, p }) => [...summaryRow(w.full_name, label, comp(p), w), ...payCells(p)]);
  if (!report.worker_id) {
    for (const team of [...new Set(pay.map((p) => p.team))]) {
      const t = teamTotal(rows.filter((r) => r.p.team === team), team);
      summary.push([...summaryRow(`סה״כ צוות ${teamName(team)}`, label, "", t, true), ...payCells(t, true)]);
    }
    const all = teamTotal(rows, "");
    summary.push([...summaryRow("סה״כ כל העובדים", label, "", all, true), ...payCells({ ...all, team: "" }, true).map((c, i) => (i === 0 ? "" : c))]);
  }
  return buildXlsx([{ name: "סיכום עובדים", columns: summaryColumns([...SUMMARY_COLUMNS, ...PAY_COLUMNS]), rows: summary }, detailSheet(report.workers)]);
}