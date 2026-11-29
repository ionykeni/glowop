import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REST_DAY_LABELS, HOLIDAY_LABELS, LEGAL_LABELS, OVERTIME_REVIEW_LABELS } from "@/lib/employmentLabels";
import FieldSelect from "./FieldSelect";

export default function ConditionFields({ form, set }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <FieldSelect label="שבוע עבודה *" value={form.workweek_days} onChange={set("workweek_days")} options={{ 5: "5 ימים", 6: "6 ימים" }} />
      <FieldSelect label="יום מנוחה שבועי *" value={form.weekly_rest_day} onChange={set("weekly_rest_day")} options={REST_DAY_LABELS} />
      <FieldSelect label="לוח חגים *" value={form.holiday_calendar} onChange={set("holiday_calendar")} options={HOLIDAY_LABELS} />
      <FieldSelect label="מסגרת משפטית / ענפית *" value={form.legal_framework} onChange={set("legal_framework")} options={LEGAL_LABELS} />
      <div className="sm:col-span-2"><FieldSelect label="הסדר שעות נוספות *" value={form.overtime_review_status} onChange={set("overtime_review_status")} options={OVERTIME_REVIEW_LABELS} /></div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label className="text-xs text-muted-foreground">הפניה למסמך / בדיקה (חובה להסדר מתועד, הסכם ענפי או רכיב גלובלי שנבדק)</Label>
        <Input value={form.review_reference} onChange={(e) => set("review_reference")(e.target.value)} placeholder="לדוגמה: חוזה עבודה מיום…, חוות דעת יועץ שכר" className="rounded-xl border-warm-line bg-card" />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label className="text-xs text-muted-foreground">הערות</Label>
        <Textarea value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className="rounded-xl border-warm-line bg-card" />
      </div>
    </div>
  );
}