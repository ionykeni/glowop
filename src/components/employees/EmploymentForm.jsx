import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { israelToday } from "@/lib/attendanceFormat";
import { useEmploymentMutation } from "@/hooks/useEmployment";
import CompensationFields from "./CompensationFields";
import ConditionFields from "./ConditionFields";

const FIELDS = ["compensation_type", "hourly_wage", "daily_wage", "daily_work_definition", "monthly_salary", "global_overtime_amount", "global_overtime_review_status",
  "workweek_days", "weekly_rest_day", "holiday_calendar", "legal_framework", "overtime_review_status", "review_reference", "notes"];
const NUMERIC = ["hourly_wage", "daily_wage", "monthly_salary", "global_overtime_amount", "workweek_days"];
const initial = (base) => ({ effective_from: "", effective_through: "", ...Object.fromEntries(FIELDS.map((k) => [k, base?.[k] == null ? "" : String(base[k])])) });
const Section = ({ title, children }) => <fieldset className="space-y-3"><legend className="mb-1 text-sm font-semibold">{title}</legend>{children}</fieldset>;

export default function EmploymentForm({ workerId, base, onDone, onCancel }) {
  const [form, setForm] = useState(() => initial(base));
  const [confirmRetro, setConfirmRetro] = useState(false);
  const [requestKey] = useState(() => crypto.randomUUID());
  const mutation = useEmploymentMutation();
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const retro = !!form.effective_from && form.effective_from < `${israelToday().slice(0, 7)}-01`;
  const submit = (e) => {
    e.preventDefault();
    const arrangement = { ...form, worker_profile_id: workerId, effective_through: form.effective_through || undefined };
    for (const k of NUMERIC) arrangement[k] = form[k] === "" ? undefined : Number(form[k]);
    mutation.mutate({ action: "create", request_key: requestKey, confirm_retroactive: retro && confirmRetro, arrangement }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="rounded-xl bg-sage/60 px-3 py-2 text-xs leading-relaxed text-sage-foreground">שמירה יוצרת הסדר חדש מתאריך התחילה. ההסדר הקודם נסגר יום לפני כן ונשמר בהיסטוריה ללא שינוי בסכומים.</p>
      <Section title="תקופת תוקף">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">תחילת תוקף *</Label><Input type="date" value={form.effective_from} onChange={(e) => set("effective_from")(e.target.value)} className="rounded-xl border-warm-line bg-card" /></div>
          <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">סיום תוקף (רשות)</Label><Input type="date" value={form.effective_through} min={form.effective_from || undefined} onChange={(e) => set("effective_through")(e.target.value)} className="rounded-xl border-warm-line bg-card" /></div>
        </div>
        {retro && <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <input type="checkbox" className="mt-0.5" checked={confirmRetro} onChange={(e) => setConfirmRetro(e.target.checked)} />
          תאריך התחילה קודם לחודש הנוכחי. אני מאשר/ת שינוי רטרואקטיבי שעשוי להשפיע על דוחות שכבר הופקו.
        </label>}
      </Section>
      <Section title="שכר"><CompensationFields form={form} set={set} /></Section>
      <Section title="תנאי העסקה"><ConditionFields form={form} set={set} /></Section>
      {mutation.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{mutation.error.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={mutation.isPending || (retro && !confirmRetro)} className="rounded-full">{mutation.isPending && <Loader2 className="animate-spin" />}שמירת הסדר</Button>
        <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onCancel}>ביטול</Button>
      </div>
    </form>
  );
}