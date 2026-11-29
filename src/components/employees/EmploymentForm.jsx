import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { israelToday } from "@/lib/attendanceFormat";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";
import { useEmploymentMutation } from "@/hooks/useEmployment";
import CompensationFields from "./CompensationFields";
import NightAllowanceFields from "./NightAllowanceFields";
import AdvancedFields from "./AdvancedFields";

const FIELDS = ["compensation_type", "hourly_wage", "daily_wage", "daily_work_definition", "monthly_salary", "monthly_hours_divisor", "global_overtime_amount",
  "global_overtime_review_status", "night_shift_allowance", "night_rule_start", "night_rule_end", "night_rule_min_minutes", "night_rule_review_status",
  "workweek_days", "weekly_rest_day", "holiday_calendar", "legal_framework", "overtime_review_status", "review_reference", "notes"];
const NUMERIC = ["hourly_wage", "daily_wage", "monthly_salary", "monthly_hours_divisor", "global_overtime_amount", "night_shift_allowance", "night_rule_min_minutes", "workweek_days"];
// "Requires review" values are shown as empty so the manager sees what still needs a decision.
const initial = (base) => ({ effective_from: "", effective_through: "",
  ...Object.fromEntries(FIELDS.map((k) => [k, base?.[k] == null || base[k] === "REQUIRES_REVIEW" ? "" : String(base[k])])) });

export default function EmploymentForm({ worker, base, onDone, onCancel }) {
  const [form, setForm] = useState(() => initial(base));
  const [confirmRetro, setConfirmRetro] = useState(false);
  const [requestKey] = useState(() => crypto.randomUUID());
  const mutation = useEmploymentMutation();
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const retro = !!form.effective_from && form.effective_from < `${israelToday().slice(0, 7)}-01`;
  const submit = (e) => {
    e.preventDefault();
    const arrangement = { ...form, worker_profile_id: worker.id, effective_through: form.effective_through || undefined };
    for (const k of NUMERIC) arrangement[k] = form[k] === "" ? undefined : Number(form[k]);
    mutation.mutate({ action: "create", request_key: requestKey, confirm_retroactive: retro && confirmRetro, arrangement }, { onSuccess: onDone });
  };
  const team = WORKER_TEAMS.find((t) => t.id === worker.default_team)?.label || "אחר";
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-cream/70 px-3 py-2 text-sm"><span>עובד: <b>{worker.full_name}</b></span><span>צוות: <b>{team}</b></span></div>
      <CompensationFields form={form} set={set} />
      <NightAllowanceFields form={form} set={set} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">תאריך תחילת תוקף *</Label>
          <Input type="date" value={form.effective_from} onChange={(e) => set("effective_from")(e.target.value)} className="rounded-xl border-warm-line bg-card" /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label className="text-xs text-muted-foreground">הערות</Label>
          <Textarea value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className="rounded-xl border-warm-line bg-card" /></div>
      </div>
      {retro && <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <input type="checkbox" className="mt-0.5" checked={confirmRetro} onChange={(e) => setConfirmRetro(e.target.checked)} />
        תאריך התחילה קודם לחודש הנוכחי. אני מאשר/ת שינוי רטרואקטיבי שעשוי להשפיע על דוחות שכבר הופקו.
      </label>}
      <AdvancedFields form={form} set={set} />
      <p className="text-xs text-muted-foreground">שמירה יוצרת הסדר חדש מתאריך התחילה; ההסדר הקודם נשמר בהיסטוריה ללא שינוי בסכומים.</p>
      {mutation.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{mutation.error.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={mutation.isPending || (retro && !confirmRetro)} className="rounded-full">{mutation.isPending && <Loader2 className="animate-spin" />}שמירת הסדר</Button>
        <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onCancel}>ביטול</Button>
      </div>
    </form>
  );
}