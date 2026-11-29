import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GLOBAL_REVIEW_LABELS } from "@/lib/employmentLabels";
import FieldSelect from "./FieldSelect";
import { Money } from "./CompensationFields";

const Time = ({ label, value, onChange }) => (
  <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">{label}</Label>
    <Input type="time" step="60" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" /></div>
);

// Optional contractual supplement. Shifts are counted only under an explicit, reviewed qualification rule.
export default function NightAllowanceFields({ form, set }) {
  const on = form.night_shift_allowance !== "";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Money label="תוספת קבועה למשמרת לילה (₪, רשות)" value={form.night_shift_allowance} onChange={set("night_shift_allowance")} />
      {on && <>
        <FieldSelect label="כלל הזכאות" value={form.night_rule_review_status} onChange={set("night_rule_review_status")} options={GLOBAL_REVIEW_LABELS} placeholder="נדרש בירור" />
        <Time label="חלון לילה – מ־ (24 שעות)" value={form.night_rule_start} onChange={set("night_rule_start")} />
        <Time label="חלון לילה – עד" value={form.night_rule_end} onChange={set("night_rule_end")} />
        <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">מינימום דקות מאומתות בחלון</Label>
          <Input type="number" min="1" max="720" step="1" dir="ltr" value={form.night_rule_min_minutes} onChange={(e) => set("night_rule_min_minutes")(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" /></div>
        <p className="rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">משמרת נספרת רק כשהכלל מסומן ״מתועד ונבדק״. נוכחות אחרי שעה מסוימת לבדה אינה מזכה בתוספת. זו תוספת חוזית, לא שעות נוספות של עבודת לילה.</p>
      </>}
    </div>
  );
}