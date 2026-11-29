import { COMPENSATION_LABELS, REST_DAY_LABELS, HOLIDAY_LABELS, LEGAL_LABELS, OVERTIME_REVIEW_LABELS, GLOBAL_REVIEW_LABELS } from "@/lib/employmentLabels";
import { fmtDay } from "@/lib/attendanceFormat";

const nis = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
const money = (v) => (v == null ? null : nis.format(v));

export default function ArrangementDetails({ a }) {
  const items = [
    ["תקופת תוקף", `${fmtDay(a.effective_from)} – ${a.effective_through ? fmtDay(a.effective_through) : "ללא תאריך סיום"}`],
    ["סוג שכר", COMPENSATION_LABELS[a.compensation_type]],
    ["שכר שעתי בסיסי", money(a.hourly_wage)],
    ["שכר יומי בסיסי", money(a.daily_wage)],
    ["הגדרת יום עבודה", a.daily_work_definition],
    ["שכר חודשי בסיסי", money(a.monthly_salary)],
    ["רכיב שעות נוספות גלובליות", money(a.global_overtime_amount)],
    ["בדיקת הרכיב הגלובלי", GLOBAL_REVIEW_LABELS[a.global_overtime_review_status]],
    ["מחלק שעות חודשי", a.monthly_hours_divisor],
    ["תוספת למשמרת לילה", money(a.night_shift_allowance)],
    ["כלל זכאות ללילה", a.night_shift_allowance ? `${a.night_rule_start ? `${a.night_rule_start}–${a.night_rule_end}, מינימום ${a.night_rule_min_minutes} דק׳ · ` : ""}${GLOBAL_REVIEW_LABELS[a.night_rule_review_status] || "נדרש בירור"}` : null],
    ["שבוע עבודה", a.workweek_days ? `${a.workweek_days} ימים` : null],
    ["יום מנוחה שבועי", REST_DAY_LABELS[a.weekly_rest_day] || "נדרש בירור"],
    ["לוח חגים", HOLIDAY_LABELS[a.holiday_calendar]],
    ["מסגרת משפטית / ענפית", LEGAL_LABELS[a.legal_framework]],
    ["הסדר שעות נוספות", OVERTIME_REVIEW_LABELS[a.overtime_review_status]],
    ["הפניה למסמך / בדיקה", a.review_reference],
    ["הערות", a.notes],
  ].filter(([, v]) => v);
  return (
    <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
      {items.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
    </dl>
  );
}