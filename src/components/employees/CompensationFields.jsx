import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { COMPENSATION_LABELS, GLOBAL_REVIEW_LABELS } from "@/lib/employmentLabels";
import FieldSelect from "./FieldSelect";

function Money({ label, value, onChange }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" />
    </div>
  );
}

export default function CompensationFields({ form, set }) {
  const type = form.compensation_type;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FieldSelect label="סוג שכר *" value={type} onChange={set("compensation_type")} options={COMPENSATION_LABELS} placeholder="בחירת סוג שכר" />
      {type === "HOURLY" && <Money label="שכר שעתי בסיסי (₪) *" value={form.hourly_wage} onChange={set("hourly_wage")} />}
      {type === "DAILY" && <Money label="שכר יומי בסיסי (₪) *" value={form.daily_wage} onChange={set("daily_wage")} />}
      {type === "DAILY" && <div className="space-y-1.5 sm:col-span-2"><Label className="text-xs text-muted-foreground">הגדרת יום עבודה (כפי שמתועדת בהסכם)</Label>
        <Input value={form.daily_work_definition} onChange={(e) => set("daily_work_definition")(e.target.value)} className="rounded-xl border-warm-line bg-card" /></div>}
      {type?.startsWith("MONTHLY") && <Money label="שכר חודשי בסיסי (₪) *" value={form.monthly_salary} onChange={set("monthly_salary")} />}
      {type === "MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT" && <>
        <Money label="רכיב שעות נוספות גלובליות (₪) *" value={form.global_overtime_amount} onChange={set("global_overtime_amount")} />
        <FieldSelect label="בדיקת הרכיב הגלובלי *" value={form.global_overtime_review_status} onChange={set("global_overtime_review_status")} options={GLOBAL_REVIEW_LABELS} />
        <p className="rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">רכיב גלובלי אינו פוטר את העובד מכללי שעות נוספות. הזכאות נקבעת בנפרד בשדה ״הסדר שעות נוספות״.</p>
      </>}
    </div>
  );
}