// English / Hebrew labels for the salary-calculation table of the confidential timesheet.
export const SALARY_LABEL = {
  ORDINARY_HOURS: ['Normal hours · שעות רגילות', 'hours'], overtime125: ['Overtime 125% · ש״נ 125%', 'hours'], overtime150: ['Overtime 150% · ש״נ 150%', 'hours'],
  weekly_rest: ['Weekly rest 150% · מנוחה שבועית', 'hours'], weekly_rest_ot175: ['Rest overtime 175% · ש״נ במנוחה', 'hours'], weekly_rest_ot200: ['Rest overtime 200% · ש״נ במנוחה', 'hours'],
  DAYS: ['Paid workdays (YOMIT) · ימי עבודה', 'days'], KONAN: ['Konan duties (NIGHT) · כוננויות', 'duties'], SHABBAT: ['Shabbat supplement · תוספת שבת', 'days'],
  MONTHLY_BASE: ['Monthly salary · שכר חודשי', 'month'], MONTHLY_HOURS: ['Monthly salary by hours · שכר לפי שעות', 'hours'], MONTHLY_DAYS: ['Monthly salary by days · שכר יחסי', 'days'],
  GLOBAL_COMPONENT: ['Global overtime (fixed) · גלובלי קבוע', 'month'], GLOBAL_DIFFERENCE: ['Overtime above global · הפרש מעל הגלובלי', ''],
  H_NORMAL: ['Normal hours (08:24 rule)', 'hours'], H_OT125: ['Overtime 125% (08:24 rule)', 'hours'], H_OT150: ['Overtime 150% (08:24 rule)', 'hours'],
  H_SATURDAY: ['Saturday hours +50%', 'hours'],
};
export const PENDING_LABEL = {
  PREMIUM_UNKNOWN: 'Overtime / weekly-rest premiums', DAILY_OVERTIME: 'Statutory overtime / weekly rest (daily-paid)', MONTHLY_DIVISOR: 'Monthly hourly-equivalent (divisor missing)',
  MONTHLY_PRORATION: 'Partial-month salary (proration not configured)', GLOBAL_COMPONENT_REVIEW: 'Global overtime component (not reviewed)', GLOBAL_REST: 'Weekly-rest work vs global component',
  GLOBAL_DIFFERENCE: 'Overtime above unreviewed global component', MONTHLY_REST: 'Weekly-rest premiums (monthly salary)', NO_ARRANGEMENT: 'Hours without an employment arrangement',
};
export const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];