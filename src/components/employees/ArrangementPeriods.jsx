import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDay } from "@/lib/attendanceFormat";
import { COMPENSATION_LABELS } from "@/lib/employmentLabels";

// All active periods (newest first) so a manager can pick any one — including historical — to correct.
export default function ArrangementPeriods({ arrangements, today, onCorrect, onCancel }) {
  const active = arrangements.filter((a) => a.status !== "VOIDED");
  return (
    <div className="space-y-2">
      <h3 className="text-base">בחירת הסדר לתיקון</h3>
      {!active.length && <p className="text-sm text-muted-foreground">אין הסדרים פעילים לתיקון.</p>}
      <ul className="space-y-2">
        {active.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warm-line/70 bg-card px-3 py-2 text-sm">
            <span><b>{COMPENSATION_LABELS[a.compensation_type]}</b> · {fmtDay(a.effective_from)} – {a.effective_through ? fmtDay(a.effective_through) : "ללא תאריך סיום"}
              {a.effective_from > today && <span className="ms-2 text-xs text-blue-800">עתידי</span>}</span>
            <Button size="sm" variant="outline" className="rounded-full border-warm-line" onClick={() => onCorrect(a)}><Pencil />תיקון</Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onCancel}>חזרה</Button>
    </div>
  );
}