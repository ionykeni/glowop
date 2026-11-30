import { useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import ArrangementPeriods from "./ArrangementPeriods";
import { Button } from "@/components/ui/button";
import { fmtDay } from "@/lib/attendanceFormat";
import { COMPENSATION_LABELS } from "@/lib/employmentLabels";
import { useEmploymentHistory } from "@/hooks/useEmployment";
import ArrangementDetails from "./ArrangementDetails";
import ConfigStatusBadge from "./ConfigStatusBadge";
import EmploymentForm from "./EmploymentForm";
import { arrangementState, configStatusOf } from "./arrangementState";

export default function ConditionsTab({ worker }) {
  // view: null | "update" | "pick" | { correct: arrangement }
  const [view, setView] = useState(null);
  const history = useEmploymentHistory(worker.id);
  if (history.isPending) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (history.isError) return <p role="alert" className="text-sm text-destructive">{history.error.message}</p>;
  const { arrangements, today } = history.data;
  const { current, upcoming, latest } = arrangementState(arrangements, today);
  const close = () => setView(null);
  if (view === "update") return <EmploymentForm worker={worker} mode="UPDATE" base={current || latest} onDone={close} onCancel={close} />;
  if (view === "pick") return <ArrangementPeriods arrangements={arrangements} today={today} onCorrect={(a) => setView({ correct: a })} onCancel={close} />;
  if (view?.correct) return <EmploymentForm key={view.correct.id} worker={worker} mode="CORRECT" target={view.correct} onDone={close} onCancel={close} />;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-warm-line/70 bg-cream/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-base">תנאים בתוקף היום</h3>
          <ConfigStatusBadge status={current ? configStatusOf(current) : upcoming ? "UPCOMING" : "MISSING"} />
        </div>
        {current ? <ArrangementDetails a={current} /> : <p className="text-sm text-muted-foreground">לא הוגדרו תנאי העסקה בתוקף להיום. חישובי שעות נוספות יסומנו ״נדרש בירור״.</p>}
      </div>
      {upcoming && <p className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-900">הסדר חדש ({COMPENSATION_LABELS[upcoming.compensation_type]}) ייכנס לתוקף ב־{fmtDay(upcoming.effective_from)}.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="rounded-full" onClick={() => setView("update")}><Plus />עדכון תנאים</Button>
        <Button type="button" variant="outline" className="rounded-full border-warm-line" disabled={!latest} onClick={() => setView("pick")}><Pencil />תיקון הסדר קיים</Button>
      </div>
      <p className="text-xs text-muted-foreground">עדכון תנאים – תנאים חדשים מתאריך שתבחרו (עבר, היום או עתיד). תיקון הסדר קיים – תיקון טעות בהסדר שכבר נשמר, כולל הסדרים היסטוריים.</p>
    </div>
  );
}