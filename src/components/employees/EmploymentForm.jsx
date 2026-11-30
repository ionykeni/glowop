import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";
import { useEmploymentMutation, useEmploymentPreview } from "@/hooks/useEmployment";
import CompensationFields from "./CompensationFields";
import NightAllowanceFields from "./NightAllowanceFields";
import AdvancedFields from "./AdvancedFields";
import ChangePreview from "./ChangePreview";

const FIELDS = ["compensation_type", "hourly_wage", "daily_wage", "daily_work_definition", "monthly_salary", "monthly_hours_divisor", "global_overtime_amount",
  "global_overtime_covered_hours", "global_overtime_review_status", "night_shift_allowance",
  "workweek_days", "weekly_rest_day", "holiday_calendar", "legal_framework", "overtime_review_status", "review_reference", "notes",
  "shabbat_supplement", "monthly_proration", "daily_regular_hours", "rest_eve_regular_hours", "night_regular_hours", "weekly_regular_hours", "weekly_rest_start", "weekly_rest_hours"];
const NUMERIC = ["hourly_wage", "daily_wage", "monthly_salary", "monthly_hours_divisor", "global_overtime_amount", "global_overtime_covered_hours", "night_shift_allowance", "workweek_days",
  "shabbat_supplement", "daily_regular_hours", "rest_eve_regular_hours", "night_regular_hours", "weekly_regular_hours", "weekly_rest_hours"];
// "Requires review" values are shown as empty so the manager sees what still needs a decision.
const initial = (base, target) => ({ effective_from: target?.effective_from || "", effective_through: target?.effective_through || "",
  ...Object.fromEntries(FIELDS.map((k) => [k, base?.[k] == null || base[k] === "REQUIRES_REVIEW" ? "" : String(base[k])])) });
const field = "rounded-xl border-warm-line bg-card";

// mode UPDATE: new conditions from a date (until the next existing period). mode CORRECT: fix `target` in place of history.
export default function EmploymentForm({ worker, mode, base, target, onDone, onCancel }) {
  const correcting = mode === "CORRECT";
  const [form, setForm] = useState(() => initial(correcting ? target : base, correcting ? target : null));
  const [reason, setReason] = useState("");
  const [confirmRetro, setConfirmRetro] = useState(false);
  const [requestKey] = useState(() => crypto.randomUUID());
  const preview = useEmploymentPreview(), saver = useEmploymentMutation();
  const set = (key) => (value) => { setForm((f) => ({ ...f, [key]: value })); preview.reset(); };
  const payload = () => {
    const arrangement = { ...form, effective_through: correcting && form.effective_through ? form.effective_through : undefined };
    for (const k of NUMERIC) arrangement[k] = form[k] === "" ? undefined : Number(form[k]);
    return { worker_id: worker.id, mode, ...(correcting ? { arrangement_id: target.id } : {}), arrangement };
  };
  const check = (e) => { e.preventDefault(); setConfirmRetro(false); saver.reset(); preview.mutate(payload()); };
  const apply = () => saver.mutate({ ...payload(), action: "apply", request_key: requestKey, fingerprint: preview.data.fingerprint,
    confirm_retroactive: confirmRetro, reason }, { onSuccess: onDone });
  const reasonNeeded = correcting || preview.data?.retroactive;
  const team = WORKER_TEAMS.find((t) => t.id === worker.default_team)?.label || "אחר";
  return (
    <form onSubmit={check} className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-cream/70 px-3 py-2 text-sm"><span>עובד: <b>{worker.full_name}</b></span><span>צוות: <b>{team}</b></span>
        <span className="font-semibold">{correcting ? "תיקון הסדר קיים" : "עדכון תנאים מתאריך"}</span></div>
      <CompensationFields form={form} set={set} />
      <NightAllowanceFields form={form} set={set} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">{correcting ? "תחילת תוקף (מתוקנת) *" : "בתוקף מתאריך *"}</Label>
          <Input type="date" value={form.effective_from} onChange={(e) => set("effective_from")(e.target.value)} className={field} /></div>
        {correcting && <div className="space-y-1.5"><Label className="text-xs text-muted-foreground">סיום תוקף (ריק = ללא תאריך סיום)</Label>
          <Input type="date" value={form.effective_through} onChange={(e) => set("effective_through")(e.target.value)} className={field} /></div>}
        <div className="space-y-1.5 sm:col-span-2"><Label className="text-xs text-muted-foreground">הערות להסדר</Label>
          <Textarea value={form.notes} onChange={(e) => set("notes")(e.target.value)} rows={2} className={field} /></div>
      </div>
      <AdvancedFields form={form} set={set} />
      <p className="text-xs text-muted-foreground">{correcting ? "התיקון מחליף את ההסדר הנבחר; תקופות סמוכות מותאמות כך שלא תהיה חפיפה. הערכים הקודמים נשמרים בהיסטוריה."
        : "התנאים יחולו מהתאריך שנבחר ועד תחילת ההסדר הבא, אם קיים. תקופות קודמות נשמרות."}</p>
      {preview.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{preview.error.message}</p>}
      {preview.data ? <ChangePreview preview={preview.data} confirmRetro={confirmRetro} setConfirmRetro={setConfirmRetro} reason={reason} setReason={setReason} reasonRequired={reasonNeeded}
        error={saver.error?.message} pending={saver.isPending} onApply={apply} onBack={() => preview.reset()} />
        : <div className="flex gap-2">
          <Button type="submit" disabled={preview.isPending} className="rounded-full">{preview.isPending && <Loader2 className="animate-spin" />}בדיקת השינוי</Button>
          <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onCancel}>ביטול</Button>
        </div>}
    </form>
  );
}