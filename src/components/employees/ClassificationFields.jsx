import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const Num = ({ label, value, onChange, ...rest }) => (
  <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">{label}</Label>
    <Input type="number" inputMode="decimal" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border-warm-line bg-card text-end" {...rest} /></div>
);

// Statutory classification thresholds, entered once per arrangement and reused for every week it covers.
// Nothing is pre-filled: without these the hours are paid at base rate only and premiums stay open.
export default function ClassificationFields({ form, set }) {
  return (
    <div className="space-y-3 sm:col-span-2">
      <p className="rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        סיווג שעות נוספות ומנוחה שבועית (לפי ההסכם או החוק שנבדק). כל עוד שדות החובה ריקים, מחושב שכר בסיס בלבד והתוספות מסומנות לבדיקה.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Num label="שעות רגילות ביום *" min="1" max="10" step="0.1" value={form.daily_regular_hours} onChange={set("daily_regular_hours")} />
        <Num label="שעות רגילות בשבוע *" min="1" max="42" step="0.1" value={form.weekly_regular_hours} onChange={set("weekly_regular_hours")} />
        <Num label="שעות רגילות בערב יום המנוחה" min="0" max="10" step="0.1" value={form.rest_eve_regular_hours} onChange={set("rest_eve_regular_hours")} />
        <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">תחילת מנוחה שבועית (בערב יום המנוחה) *</Label>
          <Input type="time" dir="ltr" value={form.weekly_rest_start} onChange={(e) => set("weekly_rest_start")(e.target.value)} className="rounded-xl border-warm-line bg-card" /></div>
        <Num label="משך המנוחה השבועית (שעות) *" min="36" max="72" step="0.5" value={form.weekly_rest_hours} onChange={set("weekly_rest_hours")} />
        <Num label="שעות רגילות במשמרת לילה" min="1" max="10" step="0.1" value={form.night_regular_hours} onChange={set("night_regular_hours")} />
      </div>
    </div>
  );
}