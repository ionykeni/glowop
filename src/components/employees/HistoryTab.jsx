import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/attendanceFormat";
import { useEmploymentHistory, useEmploymentMutation } from "@/hooks/useEmployment";
import ArrangementDetails from "./ArrangementDetails";
import ConfigStatusBadge from "./ConfigStatusBadge";
import { arrangementState, configStatusOf } from "./arrangementState";

export default function HistoryTab({ worker }) {
  const history = useEmploymentHistory(worker.id);
  const voider = useEmploymentMutation();
  if (history.isPending) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (history.isError) return <p role="alert" className="text-sm text-destructive">{history.error.message}</p>;
  const { arrangements, today } = history.data;
  const { latest } = arrangementState(arrangements, today);
  if (!arrangements.length) return <p className="py-8 text-center text-sm text-muted-foreground">אין עדיין היסטוריית תנאי העסקה לעובד זה.</p>;
  const voidOne = (a) => { if (window.confirm("לבטל את ההסדר העתידי? ההסדר הקודם יחזור לתוקפו המקורי.")) voider.mutate({ action: "void", worker_id: worker.id, arrangement_id: a.id }); };
  return (
    <ol className="space-y-3">
      {voider.error && <li role="alert" className="text-sm text-destructive">{voider.error.message}</li>}
      {arrangements.map((a) => (
        <li key={a.id} className={`rounded-2xl border border-warm-line/70 p-4 ${a.status === "VOIDED" ? "bg-cream-deep/40 opacity-70" : "bg-card"}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {a.status === "VOIDED" ? <span className="rounded-full bg-cream-deep px-2.5 py-0.5 text-xs">בוטל</span> : <ConfigStatusBadge status={configStatusOf(a)} />}
            {a.status !== "VOIDED" && latest?.id === a.id && a.effective_from > today && (
              <Button size="sm" variant="outline" className="rounded-full border-warm-line" disabled={voider.isPending} onClick={() => voidOne(a)}>ביטול הסדר עתידי</Button>
            )}
          </div>
          <ArrangementDetails a={a} />
          <p className="mt-3 border-t border-warm-line/60 pt-2 text-xs text-muted-foreground">
            נוצר ע״י {a.created_by_name || a.created_by_email} · {fmtDateTime(a.created_at)}
            {a.period_closed_at && ` · תקופה עודכנה ע״י ${a.period_closed_by_email} · ${fmtDateTime(a.period_closed_at)}`}
            {a.voided_at && ` · בוטל ע״י ${a.voided_by_email} · ${fmtDateTime(a.voided_at)}`}
          </p>
        </li>
      ))}
    </ol>
  );
}