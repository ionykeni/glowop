import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { COMPENSATION_LABELS, GLOBAL_REVIEW_LABELS } from "@/lib/employmentLabels";
import FieldSelect from "./FieldSelect";
import GlobalTotal from "./GlobalTotal";

export function Money({ label, value, onChange }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input type="number" inputMode="decimal" min="0" step="0.01" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" />
    </div>
  );
}

const WAGE = { HOURLY: ["hourly_wage", "שכר שעתי (₪) *"], DAILY: ["daily_wage", "שכר יומי חוזי (₪) *"],
  MONTHLY: ["monthly_salary", "שכר חודשי בסיסי (₪) *"], MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT: ["monthly_salary", "שכר חודשי בסיסי (₪) *"] };

export default function CompensationFields({ form, set }) {
  const type = form.compensation_type, wage = WAGE[type];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FieldSelect label="סוג שכר *" value={type} onChange={set("compensation_type")} options={COMPENSATION_LABELS} placeholder="בחירת סוג שכר" />
      {wage && <Money label={wage[1]} value={form[wage[0]]} onChange={set(wage[0])} />}
      {type === "MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT" && <>
        <Money label="רכיב שעות נוספות גלובליות (₪) *" value={form.global_overtime_amount} onChange={set("global_overtime_amount")} />
        <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">שעות נוספות חודשיות שהרכיב מכסה (לפי ההסכם)</Label>
          <Input type="number" inputMode="decimal" min="0" step="0.5" dir="ltr" value={form.global_overtime_covered_hours} onChange={(e) => set("global_overtime_covered_hours")(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" /></div>
        <FieldSelect label="בדיקת הרכיב הגלובלי" value={form.global_overtime_review_status} onChange={set("global_overtime_review_status")} options={GLOBAL_REVIEW_LABELS} />
        <GlobalTotal form={form} />
      </>}
    </div>
  );
}