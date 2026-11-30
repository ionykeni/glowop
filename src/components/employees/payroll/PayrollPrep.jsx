import { useState } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { israelToday, monthOf, monthTitle, shiftMonth } from "@/lib/attendanceFormat";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";
import { downloadXlsx } from "@/lib/xlsxWriter";
import { usePayrollPrep } from "@/hooks/useEmployment";
import PeriodNav from "@/components/attendance/PeriodNav";
import { WorkerSelect } from "@/components/attendance/ManagerFilters";
import { PAYROLL_LEGAL } from "@/components/attendance/payrollPresentation";
import PayPrepRow, { LEGAL_COLS } from "./PayPrepRow";
import PayrollCorrectionsNotice from "./PayrollCorrectionsNotice";
import KonanDutiesPanel from "./KonanDutiesPanel";
import { PAY_NOTICE, money } from "./payPrepLabels";
import { payPrepWorkbook, payPrepXlsxName } from "./payPrepXlsx";

const HEAD = ["עובד", "מאומת", ...LEGAL_COLS.map((k) => PAYROLL_LEGAL[k]), "ימים", "כוננויות", "תוספת כוננות", "משמרות שבת", "בסיס", "תוספות", "רכיבים שחושבו", "סה״כ", "מצב"];

export default function PayrollPrep({ workers }) {
  const current = monthOf(israelToday());
  const [month, setMonth] = useState(current), [workerId, setWorkerId] = useState("");
  const q = usePayrollPrep(month, workerId);
  const label = monthTitle(month);
  const exportXlsx = () => downloadXlsx(payPrepWorkbook(q.data), payPrepXlsxName(q.data));
  return (
    <section className="space-y-4">
      <div className="att-card space-y-3 p-4 sm:p-5">
        <div><h2 className="text-xl">הכנת שכר חודשית</h2><p className="mt-1 text-sm font-semibold text-amber-800">{PAY_NOTICE}</p></div>
        <div className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <PeriodNav label={label} onPrev={() => setMonth(shiftMonth(month, -1))} onNext={() => setMonth(shiftMonth(month, 1))} nextDisabled={month >= current} />
          <WorkerSelect ariaLabel="בחירת עובד להכנת שכר" value={workerId} onChange={setWorkerId} workers={workers} allLabel="כל העובדים" />
          <Button variant="outline" className="rounded-full border-warm-line" disabled={!q.data?.pay?.length || q.isFetching} onClick={exportXlsx}><FileSpreadsheet />ייצוא Excel חסוי</Button>
        </div>
        <p className="text-xs text-muted-foreground">שעות מוצגות כ־HH:mm ומתחת כשעות עשרוניות (01:30 = 1.50). תעריפי 125%/150%/175%/200% הם מכפילי שכר, לא המרת זמן. כל עובד מחושב לפי ההסדר שבתוקף בכל יום.</p>
      </div>
      {q.data && <PayrollCorrectionsNotice corrections={q.data.corrections} workers={q.data.report.workers} generatedAt={q.data.report.generated_at} />}
      {q.data && workerId && <KonanDutiesPanel worker={q.data.report.workers[0]} />}
      {q.isPending ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : q.isError ? <p role="alert" className="text-sm text-destructive">{q.error.message}</p>
        : !q.data.pay.length ? <p className="py-10 text-center text-sm text-muted-foreground">אין נתוני נוכחות או תנאי העסקה לחודש זה.</p>
        : <div className="att-card overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="bg-cream-deep/50 text-xs text-muted-foreground"><tr>{HEAD.map((h) => <th key={h} className="whitespace-nowrap px-2.5 py-2 text-start font-semibold">{h}</th>)}</tr></thead>
            <tbody>{q.data.pay.map((p) => <PayPrepRow key={p.worker_profile_id} p={p} />)}</tbody>
          </table>
          {!workerId && <div className="flex flex-wrap gap-2 border-t border-warm-line/60 p-3 text-xs">
            {q.data.teams.map((t) => <span key={t.team} className="rounded-full bg-cream px-3 py-1">סה״כ {WORKER_TEAMS.find((x) => x.id === t.team)?.label || "אחר"}: {t.total_pay == null ? `רכיבים שחושבו ${money(t.calculated_pay)} (הערכה, לא סה״כ)` : money(t.total_pay)} · {t.workers} עובדים</span>)}
          </div>}
        </div>}
    </section>
  );
}