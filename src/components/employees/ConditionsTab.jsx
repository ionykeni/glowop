import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDay } from "@/lib/attendanceFormat";
import { COMPENSATION_LABELS } from "@/lib/employmentLabels";
import { useEmploymentHistory } from "@/hooks/useEmployment";
import ArrangementDetails from "./ArrangementDetails";
import ConfigStatusBadge from "./ConfigStatusBadge";
import EmploymentForm from "./EmploymentForm";
import { arrangementState, configStatusOf } from "./arrangementState";

export default function ConditionsTab({ worker }) {
  const [adding, setAdding] = useState(false);
  const history = useEmploymentHistory(worker.id);
  if (history.isPending) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (history.isError) return <p role="alert" className="text-sm text-destructive">{history.error.message}</p>;
  const { current, upcoming, latest } = arrangementState(history.data.arrangements, history.data.today);
  if (adding) return <EmploymentForm workerId={worker.id} base={latest} onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />;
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
      <Button type="button" className="rounded-full" onClick={() => setAdding(true)}><Plus />הסדר חדש מתאריך</Button>
    </div>
  );
}