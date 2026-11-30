import { fmtDateTime, fmtDay } from "@/lib/attendanceFormat";
import { CHANGE_MODE_LABELS, COMPENSATION_LABELS } from "@/lib/employmentLabels";

const nis = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });
const wage = (a) => [a.hourly_wage, a.daily_wage, a.monthly_salary].filter((v) => v != null).map((v) => nis.format(v)).join(" / ");
const line = (a) => `${COMPENSATION_LABELS[a.compensation_type]} ${wage(a)} · ${fmtDay(a.effective_from)} – ${a.effective_through ? fmtDay(a.effective_through) : "ללא סיום"}${a.status === "VOIDED" ? " (הוחלף/בוטל)" : ""}`;

// Audit trail: who changed what, when, from which date, why — with the values before and after.
export default function ChangeLogList({ changes }) {
  if (!changes.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-base">יומן שינויים</h3>
      <ol className="space-y-2">
        {changes.map((c) => (
          <li key={c.id} className="rounded-2xl border border-warm-line/70 bg-card p-3 text-xs">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
              <b>{CHANGE_MODE_LABELS[c.mode]}</b>
              {c.retroactive && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">רטרואקטיבי</span>}
              <span className="text-muted-foreground">{c.editor_name || c.editor_email} · {fmtDateTime(c.changed_at)}</span>
            </div>
            <p>תקופה מושפעת: {fmtDay(c.affected_from)} – {c.affected_through ? fmtDay(c.affected_through) : "ללא סיום"}</p>
            {c.reason && <p>סיבה: {c.reason}</p>}
            {c.before.length > 0 && <div className="mt-1.5"><span className="text-muted-foreground">לפני:</span><ul className="ms-3 list-disc">{c.before.map((a) => <li key={a.id}>{line(a)}</li>)}</ul></div>}
            {c.after.length > 0 && <div className="mt-1"><span className="text-muted-foreground">אחרי:</span><ul className="ms-3 list-disc">{c.after.map((a) => <li key={a.id}>{line(a)}</li>)}</ul></div>}
          </li>
        ))}
      </ol>
    </section>
  );
}