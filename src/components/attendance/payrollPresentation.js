import { fmtDateTime } from "../../lib/attendanceFormat.js";

export const PAYROLL_NOTICE = "טיוטת דוח שעות בלבד – לא דוח סופי לשכר";
export const PAYROLL_METHOD = "השעות מחושבות לפי שעון ישראל ומחולקות לפי תאריך. סכומים אינם סופרים חפיפות פעמיים; לא נוכו הפסקות שלא תועדו. שעות פעילות, לא מאומתות ושעות עם תיקון ממתין אינן חלק מהסכום המאומת.";
export const PAYROLL_LEGAL = {
  regular: "שעות רגילות", overtime125: "שעות נוספות 125%", overtime150: "שעות נוספות 150%",
  weekly_rest: "מנוחה שבועית 150%", weekly_rest_ot175: "נוספות במנוחה 175%", weekly_rest_ot200: "נוספות במנוחה 200%",
  holiday: "חג", unresolved: "נדרש בירור",
};
export const PAYROLL_REASONS = {
  ARRANGEMENT: "לא נמצא הסדר סיווג תקף ומאומת לכל שבוע העבודה; יש לבדוק כיסוי, סף שבועי וחלונות מנוחה וחג.",
  ATTENDANCE: "בשבוע קיימים נתונים שדורשים בדיקה: חפיפה, רשומה פתוחה, לא מאומתת או תיקון ממתין.",
  NIGHT: "עבודת לילה או עבודה מעבר לחצות מחייבת בדיקת שיוך ליום העבודה וכללי הסף.",
  DAILY_LIMIT: "חסר סף יומי מאומת לאחד מימי העבודה בשבוע.",
  SPECIAL: "שבוע עם עבודה במנוחה שבועית או בחג מחייב בדיקת זכאות וכללי שילוב עם שעות נוספות.",
};
export const PAYROLL_RULE_ISSUES = {
  DATES: "תאריכי התחולה של הסדר הסיווג אינם תקינים.", MISSING: "לא הוגדר הסדר סיווג לשבוע זה.", OVERLAP: "יש יותר מהסדר סיווג אחד החופף לשבוע.",
  COVERAGE: "הסדר הסיווג אינו מכסה את כל השבוע.", UNVERIFIED: "נתוני ההסדר לא אומתו או שחסרה אסמכתת בדיקה.", UNSUPPORTED: "מסגרת הסיווג אינה נתמכת.",
  WEEKLY_LIMIT: "הסף השבועי חסר או אינו תקין.", DAILY_LIMITS: "רשימת הספים היומיים חסרה או אינה תקינה.", WINDOWS: "חלונות מנוחה שבועית או חג חסרים או אינם תקינים.",
};
export const PAYROLL_KIND = { verified: "מאומתת", pending: "תיקון ממתין", unverified: "לא מאומתת", active: "פעילה" };
export const PAYROLL_SUMMARY = { verified: "שעות מאומתות", active: "זמן פעיל (משוער)", unverified: "זמן לא מאומת", pending: "זמן ברשומות בתיקון" };
export const PAYROLL_HEADERS = ["תאריך", "כניסה בפועל", "יציאה בפועל", "משך הרשומה", "נספר ליום", "מצב"];
export const PAYROLL_REQUEST_TYPES = { ADD: "הוספה", EDIT: "עדכון", VOID: "ביטול" };
export const PAYROLL_REQUEST_HEADERS = ["תאריך", "בקשה", "כניסה מבוקשת", "יציאה מבוקשת", "מצב"];
// Duration as HH:mm (whole minutes shown; exact milliseconds stay the source of truth for every total).
export const duration = (ms) => {
  if (ms == null) return "—";
  const m = Math.floor(Math.max(0, ms) / 60_000);
  return [Math.floor(m / 60), m % 60].map((x) => String(x).padStart(2, "0")).join(":");
};
// Decimal payroll hours: 01:30 → 1.5, 01:50 → 1.8333… (a time conversion; 150% is a rate, never a time format).
export const decimalHours = (ms) => (ms == null ? null : ms / 3_600_000);
export const decimalText = (ms) => (ms == null ? "—" : decimalHours(ms).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const stamp = (iso) => iso ? fmtDateTime(iso) : "—";
export const rowStatus = (row) => [PAYROLL_KIND[row.kind], row.corrected && "תוקנה", row.overlap && "חפיפה", row.invalid && "זמנים חסרים או לא תקינים"].filter(Boolean).join(" · ");
export const endText = (row) => row.end_at ? `${stamp(row.end_at)}${row.estimated_end ? " (סגירה אוטומטית)" : ""}` : "—";
export const requestStatus = (req) => req.status === "APPROVING" ? "בתהליך אישור" : "ממתינה לאישור";