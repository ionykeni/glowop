// Builds the payroll-hours workbook from the SAME authorized report payload used by the screen and PDF.
// No recalculation: every number is copied from the report. Wage amounts are never part of this payload.
// Durations are numeric Excel times ([hh]:mm); decimal hours are numeric hours (01:30 → 1.5) at full precision.
import { buildXlsx, XLSX_STYLE as S } from "../../lib/xlsxWriter.js";
import { addDays } from "../../lib/attendanceFormat.js";
import { compensationText } from "../../lib/employmentLabels.js";
import { PAYROLL_KIND, PAYROLL_LEGAL, PAYROLL_REASONS, PAYROLL_REQUEST_TYPES, requestStatus } from "./payrollPresentation.js";

const DAY_MS = 86_400_000, HOUR_MS = 3_600_000, EPOCH = Date.UTC(1899, 11, 30);
export const dur = (ms, s = S.duration) => (ms == null ? null : { v: ms / DAY_MS, s });
export const dec = (ms, s = S.decimal) => (ms == null ? null : { v: ms / HOUR_MS, s });
const dateCell = (date) => ({ v: (Date.parse(`${date}T00:00:00Z`) - EPOCH) / DAY_MS, s: S.date });
const israelParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export function israelSerial(iso) {
  if (!iso) return null;
  const p = Object.fromEntries(israelParts.formatToParts(new Date(iso)).map((x) => [x.type, Number(x.value)]));
  return { v: (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - EPOCH) / DAY_MS, s: S.datetime };
}
export const LEGAL_KEYS = Object.keys(PAYROLL_LEGAL);
const notVerified = (h) => h.active + h.unverified + h.pending;

export const SUMMARY_COLUMNS = ["עובד", "חודש", "סוג שכר", "שעות מאומתות", "שעות מאומתות (עשרוני)",
  ...LEGAL_KEYS.flatMap((k) => [PAYROLL_LEGAL[k], `${PAYROLL_LEGAL[k]} (עשרוני)`]),
  "שעות לא מאומתות / ממתינות", "בקשות תיקון ממתינות", "ימים עם שעות מאומתות"];
export const DETAIL_COLUMNS = ["עובד", "תאריך", "כניסה (מאושרת)", "יציאה (מאושרת)", "כניסה מקורית לפני תיקון", "יציאה מקורית לפני תיקון",
  "משך הרשומה", "נספר ליום", "נספר ליום (עשרוני)", "סה״כ מאומת ליום", "סה״כ מאומת ליום (עשרוני)", ...LEGAL_KEYS.map((k) => PAYROLL_LEGAL[k]), "מצב הרשומה", "דגלי בדיקה"];

export function summaryRow(name, label, comp, x, total = false) {
  const d = (ms) => dur(ms, total ? S.totalDuration : S.duration), h = (ms) => dec(ms, total ? S.totalDecimal : S.decimal);
  return [total ? { text: name, s: S.totalText } : name, label, comp, d(x.hours.verified), h(x.hours.verified),
    ...LEGAL_KEYS.flatMap((k) => [d(x.legal[k]), h(x.legal[k])]), d(notVerified(x.hours)), x.pending_count, x.worked_days];
}

const weekReasons = (worker, date) => worker.review_weeks.filter((w) => w.week <= date && addDays(w.week, 6) >= date)
  .flatMap((w) => w.reasons.map((r) => PAYROLL_REASONS[r]));

export function detailRows(worker) {
  const rows = [];
  for (const day of worker.days) {
    const reasons = weekReasons(worker, day.date);
    day.rows.forEach((r, i) => {
      const flags = [...(i ? [] : reasons), r.overlap && "חפיפה בין רשומות", r.estimated_end && "סגירה אוטומטית – זמן יציאה משוער",
        r.invalid && "זמנים חסרים או לא תקינים", r.day_ms != null && r.day_ms !== r.session_ms && "רשומה חוצת יום – נספר החלק של יום זה"].filter(Boolean);
      rows.push([worker.full_name, dateCell(day.date), israelSerial(r.start_at), israelSerial(r.end_at), israelSerial(r.original_start_at), israelSerial(r.original_end_at),
        dur(r.session_ms), dur(r.counted_ms), dec(r.counted_ms), i ? null : dur(day.hours.verified), i ? null : dec(day.hours.verified),
        ...LEGAL_KEYS.map((k) => (i || !day.legal ? null : dur(day.legal[k]))),
        [PAYROLL_KIND[r.kind], r.corrected && "תוקנה ע״י מנהל"].filter(Boolean).join(" · "), flags.join(" | ")]);
    });
  }
  for (const p of worker.pending) {
    rows.push([worker.full_name, dateCell(p.date), israelSerial(p.start_at), israelSerial(p.end_at), null, null, null, null, null, null, null, ...LEGAL_KEYS.map(() => null),
      `בקשת תיקון (${PAYROLL_REQUEST_TYPES[p.type]}) · ${requestStatus(p)}`, "השעות המבוקשות לא נספרו"]);
  }
  return rows;
}

export const summaryColumns = (titles) => titles.map((title, i) => ({ title, width: i < 3 ? 26 : 14 }));
export const detailSheet = (workers) => ({ name: "פירוט שעות",
  columns: DETAIL_COLUMNS.map((title, i) => ({ title, width: [24, 12, 18, 18, 18, 18].at(i) ?? (i >= DETAIL_COLUMNS.length - 2 ? 48 : 13) })),
  rows: workers.flatMap(detailRows) });

export function payrollWorkbook(report, label) {
  const summary = report.workers.map((w) => summaryRow(w.full_name, label, compensationText(w.employment), w));
  if (!report.worker_id) summary.push(summaryRow("סה״כ כל העובדים", label, "", { ...report.team }, true));
  return buildXlsx([{ name: "סיכום עובדים", columns: summaryColumns(SUMMARY_COLUMNS), rows: summary }, detailSheet(report.workers)]);
}

export const payrollXlsxName = (report, prefix = "דוח-שעות-לשכר") => `${prefix}-${report.month}${report.worker_id ? `-${report.workers[0]?.full_name || "עובד"}` : "-כל-העובדים"}.xlsx`
  .replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "-");