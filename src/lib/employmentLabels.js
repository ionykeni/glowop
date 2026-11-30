// Hebrew labels for employment conditions (shared by the employee module and payroll exports).
export const COMPENSATION_LABELS = {
  HOURLY: "שעתי",
  DAILY: "יומי",
  MONTHLY: "חודשי",
  MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT: "חודשי + שעות נוספות גלובליות",
};
export const REST_DAY_LABELS = { SATURDAY: "שבת", FRIDAY: "שישי", SUNDAY: "ראשון" };
export const HOLIDAY_LABELS = {
  ISRAEL_JEWISH: "חגי ישראל – יהודיים",
  ISRAEL_MUSLIM: "חגים מוסלמיים",
  ISRAEL_CHRISTIAN: "חגים נוצריים",
  ISRAEL_DRUZE: "חגים דרוזיים",
  REQUIRES_REVIEW: "נדרש בירור",
};
export const LEGAL_LABELS = {
  IL_HOURS_OF_WORK_AND_REST_LAW: "חוק שעות עבודה ומנוחה (כללי)",
  IL_SECTOR_AGREEMENT_OR_EXTENSION_ORDER: "הסכם ענפי / צו הרחבה (לפי מסמך)",
  REQUIRES_REVIEW: "נדרש בירור",
};
export const OVERTIME_REVIEW_LABELS = {
  REQUIRES_REVIEW: "נדרש בירור",
  STATUTORY_RULES_APPLY: "חלים כללי שעות נוספות לפי החוק",
  DOCUMENTED_ARRANGEMENT_REVIEWED: "הסדר מתועד שנבדק",
};
export const GLOBAL_REVIEW_LABELS = { REQUIRES_REVIEW: "נדרש בירור", DOCUMENTED_AND_REVIEWED: "מתועד ונבדק" };
export const CONFIG_STATUS_LABELS = {
  COMPLETE: "מוגדר",
  REQUIRES_REVIEW: "נדרש בירור",
  UPCOMING: "ייכנס לתוקף",
  PARTIAL: "כיסוי חלקי בחודש",
  MISSING: "לא הוגדר",
};
export const CHANGE_MODE_LABELS = { UPDATE: "עדכון תנאים", CORRECT: "תיקון הסדר קיים", VOID: "ביטול הסדר" };
export const IMPACT_LABELS = {
  CORRECTED: "ההסדר מתוקן",
  REPLACED: "יוחלף בתנאים החדשים",
  SHORTENED: "תקופתו תקוצר",
  SPLIT: "יפוצל סביב התקופה החדשה",
  CANCELLED: "יבוטל",
  EXTENDED: "יחזור לתקופתו הקודמת",
};
export const compensationText = (employment) => {
  if (!employment?.compensation_types?.length) return CONFIG_STATUS_LABELS.MISSING;
  const types = employment.compensation_types.map((t) => COMPENSATION_LABELS[t] || t).join(" / ");
  return employment.status === "COMPLETE" ? types : `${types} (${CONFIG_STATUS_LABELS[employment.status]})`;
};