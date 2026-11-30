import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { REST_DAY_LABELS, HOLIDAY_LABELS, LEGAL_LABELS, OVERTIME_REVIEW_LABELS } from "@/lib/employmentLabels";
import FieldSelect from "./FieldSelect";
import ClassificationFields from "./ClassificationFields";

const PRORATION_LABELS = { FULL_MONTH: "חודש מלא בלבד", CALENDAR_DAYS: "יחסי לפי ימי תוקף בחודש", HOURS_WORKED: "לפי שעות עבודה ÷ מחלק" };

const Text = ({ label, value, onChange, type = "text", ...rest }) => (
  <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">{label}</Label>
    <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border-warm-line bg-card" {...rest} /></div>
);

// Uncommon legal settings. Anything left empty is saved as "נדרש בירור" and stays flagged in payroll.
export default function AdvancedFields({ form, set }) {
  const [open, setOpen] = useState(false);
  const type = form.compensation_type;
  return (
    <div className="rounded-2xl border border-warm-line/70">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold">
        הגדרות מתקדמות (משפטיות וחריגות)<ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="grid gap-3 border-t border-warm-line/60 p-4 sm:grid-cols-2">
        <Text label="סיום תוקף (רשות)" type="date" value={form.effective_through} min={form.effective_from || undefined} onChange={set("effective_through")} />
        {type === "DAILY" && <Text label="הגדרת יום עבודה (לפי ההסכם)" value={form.daily_work_definition} onChange={set("daily_work_definition")} />}
        {type?.startsWith("MONTHLY") && <Text label="מחלק שעות חודשי (לפי ההסכם, רשות)" type="number" min="1" max="400" dir="ltr" value={form.monthly_hours_divisor} onChange={set("monthly_hours_divisor")} />}
        <FieldSelect label="שבוע עבודה" value={form.workweek_days} onChange={set("workweek_days")} options={{ 5: "5 ימים", 6: "6 ימים" }} placeholder="נדרש בירור" />
        <FieldSelect label="יום מנוחה שבועי" value={form.weekly_rest_day} onChange={set("weekly_rest_day")} options={REST_DAY_LABELS} placeholder="נדרש בירור" />
        <FieldSelect label="לוח חגים" value={form.holiday_calendar} onChange={set("holiday_calendar")} options={HOLIDAY_LABELS} placeholder="נדרש בירור" />
        <FieldSelect label="מסגרת משפטית / ענפית" value={form.legal_framework} onChange={set("legal_framework")} options={LEGAL_LABELS} placeholder="נדרש בירור" />
        <FieldSelect label="הסדר שעות נוספות" value={form.overtime_review_status} onChange={set("overtime_review_status")} options={OVERTIME_REVIEW_LABELS} placeholder="נדרש בירור" />
        {type === "MONTHLY" && <FieldSelect label="שכר חודשי חלקי" value={form.monthly_proration} onChange={set("monthly_proration")} options={PRORATION_LABELS} placeholder="חודש מלא בלבד" />}
        <Text label="הפניה למסמך / בדיקה" value={form.review_reference} onChange={set("review_reference")} placeholder="לדוגמה: חוזה עבודה מיום…" />
        <ClassificationFields form={form} set={set} />
      </div>}
    </div>
  );
}