// Labels and arithmetic text for each priced payroll component (confidential pay preparation only).
export const MATH_EN = {
  ORDINARY_HOURS: 'Ordinary hours', overtime125: 'Overtime x1.25', overtime150: 'Overtime x1.5', weekly_rest_ot175: 'Weekly-rest overtime x1.75',
  weekly_rest_ot200: 'Weekly-rest overtime x2.0', REST_PREMIUM: 'Weekly-rest premium +50%', DAYS: 'Paid days', MONTHLY_BASE: 'Monthly salary',
  MONTHLY_DAYS: 'Monthly salary, calendar-day proration', MONTHLY_HOURS: 'Monthly salary by hours worked', GLOBAL_COMPONENT: 'Fixed global overtime component',
  GLOBAL_DIFFERENCE: 'Overtime value above global component', KONAN: 'Konan duties', SHABBAT: 'Shabbat supplement',
};
export const MATH_HE = {
  ORDINARY_HOURS: 'שעות רגילות', overtime125: 'שעות נוספות 125%', overtime150: 'שעות נוספות 150%', weekly_rest_ot175: 'נוספות במנוחה 175%',
  weekly_rest_ot200: 'נוספות במנוחה 200%', REST_PREMIUM: 'תוספת מנוחה שבועית (+50%)', DAYS: 'ימי עבודה', MONTHLY_BASE: 'שכר חודשי',
  MONTHLY_DAYS: 'שכר חודשי יחסי (ימים)', MONTHLY_HOURS: 'שכר חודשי לפי שעות', GLOBAL_COMPONENT: 'רכיב שעות נוספות גלובלי (קבוע)',
  GLOBAL_DIFFERENCE: 'הפרש מעל הרכיב הגלובלי', KONAN: 'כוננויות', SHABBAT: 'תוספת שבת',
};
const n = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const f = (v) => n.format(v);
// e.g. "19 × 550 = 10,450", "5.9 × 51 × 1.25 = 376.13", "(90.16 / 182) × 13,333 = 6,604.96", "14,000"
export function mathText(m) {
  if (m.code === 'MONTHLY_HOURS') return `(${f(m.qty)} / ${f(m.divisor)}) × ${f(m.salary)} = ${f(m.amount)}`;
  if (m.code === 'MONTHLY_DAYS') return `(${f(m.qty)} / ${f(m.of)}) × ${f(m.salary)} = ${f(m.amount)}`;
  if (m.code === 'GLOBAL_DIFFERENCE') return `${f(m.value)} − ${f(m.component)} = ${f(m.amount)}`;
  if (m.qty == null) return f(m.amount);
  return `${f(m.qty)} × ${f(m.rate)}${m.factor ? ` × ${m.factor}` : ''} = ${f(m.amount)}`;
}
export const RULE_GAP_LABELS = {
  legal_framework: 'מסגרת משפטית', overtime_review_status: 'הסדר שעות נוספות', holiday_calendar: 'לוח חגים', weekly_rest_day: 'יום מנוחה שבועי',
  daily_regular_hours: 'שעות רגילות ביום', weekly_regular_hours: 'שעות רגילות בשבוע', weekly_rest_start: 'תחילת מנוחה שבועית', weekly_rest_hours: 'משך מנוחה שבועית',
};