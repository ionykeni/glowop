// Labels for the confidential pay-preparation view (employment managers only).
import { duration } from "../../attendance/payrollPresentation.js";
export const PAY_FLAGS = {
  NO_ARRANGEMENT: "חסרים תנאי העסקה לחלק מימי העבודה",
  COVERAGE_GAP: "תנאי ההעסקה אינם מכסים את כל החודש",
  ARRANGEMENT_REVIEW: "הגדרות משפטיות בתנאי ההעסקה מסומנות ״נדרש בירור״",
  NOT_VERIFIED: "קיימות שעות לא מאומתות, פעילות או תיקון ממתין",
  UNRESOLVED_HOURS: "שעות שלא סווגו (רגילות / נוספות) – לא תומחרו",
  REVIEW_WEEKS: "שבועות עם נתונים שמחייבים בדיקה (לילה, מנוחה, חג או סף יומי חסר)",
  PREMIUM_UNKNOWN: "שעות חג או שעות לא מסווגות – תוספת לא חושבה",
  DAILY_OVERTIME: "עובד יומי עם שעות נוספות / מנוחה – התוספת לא חושבה",
  DAILY_DEFINITION: "חושב יום שכר לכל תאריך עם משמרת מאומתת; יש להשלים בתנאי ההעסקה את הגדרת יום העבודה לאישור",
  MONTH_OPEN: "חודש הדוח טרם הסתיים; אין לקבוע סכום סופי",
  MONTHLY_COMPLETENESS: "יש לאמת תקופת העסקה, היעדרויות ותשלומי החודש לפני קביעת סכום לתשלום",
  GLOBAL_COMPONENT_REVIEW: "רכיב השעות הנוספות הגלובלי טרם אומת ואינו כלול בהערכה",
  NIGHT_OVERLAP: "משמרות חופפות לא נספרו לתוספת לילה; יש לאמת זכאות ללא ספירה כפולה",
  MONTHLY_PRORATION: "שינוי תנאים באמצע החודש – חלקיות שכר חודשי לא חושבה",
  MONTHLY_DIVISOR: "חסר מחלק שעות חודשי – שעות נוספות לא תומחרו",
  MONTHLY_REST: "עבודה במנוחה לעובד חודשי – התוספת לא חושבה",
  GLOBAL_OVERTIME: "רכיב גלובלי – שעות נוספות לא תומחרו בנפרד",
  GLOBAL_REST: "עבודה במנוחה שבועית – לא מכוסה אוטומטית ברכיב הגלובלי; התוספת לא חושבה",
  GLOBAL_COVERAGE_MISSING: "לא תועד כמה שעות נוספות הרכיב הגלובלי מכסה – אין להניח כיסוי בלתי מוגבל",
  GLOBAL_HOURS_EXCEEDED: "השעות הנוספות בפועל עולות על השעות שהרכיב הגלובלי מכסה – נדרשת בדיקה",
  GLOBAL_DIFFERENCE: "שווי השעות הנוספות בפועל עולה על הרכיב הגלובלי – ההפרש לא נכלל עד אימות הרכיב",
  NIGHT_RULE: "הוגדרה תוספת לילה ללא כלל זכאות שנבדק – משמרות לילה לא נספרו",
  SHABBAT_UNCONFIRMED: "יש משמרות ביום המנוחה שטרם סווגו – תוספת השבת עבורן לא נספרה",
  SHABBAT_STATUTORY: "תוספת השבת החוזית אינה מחליפה תשלום מנוחה שבועית לפי חוק – יש לבדוק הפרש",
  RULE_SETTINGS: "חסרות הגדרות סיווג שעות בתנאי ההעסקה – שולם שכר בסיס בלבד, תוספות לא חושבו",
  KONAN_RATE: "סומנו כוננויות אך לא הוגדרה תוספת כוננות בתנאי ההעסקה – התוספת לא חושבה",
};
// "Not priced" entries: what is missing plus the affected hours (HH:mm), so the gap is visible next to the estimate.
export const unpricedText = (list) => list.map((u) => (u.ms ? `${PAY_FLAGS[u.code] || u.code} (${duration(u.ms)})` : PAY_FLAGS[u.code] || u.code)).join(" | ");
export const NO_TOTAL = "אין סה״כ – קיימים רכיבים שלא תומחרו";
export const PAY_NOTICE = "טיוטת הכנה לשכר בלבד – לא תלוש ולא חישוב סופי. ללא מס, פנסיה, ניכויים או עיגול.";
const nis = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (v) => (v == null ? "—" : nis.format(v));