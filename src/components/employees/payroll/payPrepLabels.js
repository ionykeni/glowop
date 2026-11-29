// Labels for the confidential pay-preparation view (employment managers only).
export const PAY_FLAGS = {
  NO_ARRANGEMENT: "חסרים תנאי העסקה לחלק מימי העבודה",
  COVERAGE_GAP: "תנאי ההעסקה אינם מכסים את כל החודש",
  ARRANGEMENT_REVIEW: "הגדרות משפטיות בתנאי ההעסקה מסומנות ״נדרש בירור״",
  NOT_VERIFIED: "קיימות שעות לא מאומתות, פעילות או תיקון ממתין",
  UNRESOLVED_HOURS: "שעות שלא סווגו (רגילות / נוספות) – תומחרו בתעריף בסיס בלבד",
  REVIEW_WEEKS: "שבועות עם נתונים שמחייבים בדיקה (לילה, מנוחה, חג או סף יומי חסר)",
  PREMIUM_UNKNOWN: "שעות חג או שעות לא מסווגות – תוספת לא חושבה",
  DAILY_OVERTIME: "עובד יומי עם שעות נוספות / מנוחה – התוספת לא חושבה",
  DAILY_DEFINITION: "חסרה הגדרת יום עבודה לעובד יומי",
  MONTHLY_PRORATION: "שינוי תנאים באמצע החודש – חלקיות שכר חודשי לא חושבה",
  MONTHLY_DIVISOR: "חסר מחלק שעות חודשי – שעות נוספות לא תומחרו",
  MONTHLY_REST: "עבודה במנוחה לעובד חודשי – התוספת לא חושבה",
  GLOBAL_OVERTIME: "רכיב גלובלי – שעות נוספות לא תומחרו בנפרד",
  NIGHT_RULE: "הוגדרה תוספת לילה ללא כלל זכאות שנבדק – משמרות לילה לא נספרו",
};
export const PAY_NOTICE = "טיוטת הכנה לשכר בלבד – לא תלוש ולא חישוב סופי. ללא מס, פנסיה, ניכויים או עיגול.";
const nis = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (v) => (v == null ? "—" : nis.format(v));