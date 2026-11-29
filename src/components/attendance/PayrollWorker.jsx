import { fmtDay, addDays } from "@/lib/attendanceFormat";
import PayrollSummary from "./PayrollSummary";
import PayrollDailyTable from "./PayrollDailyTable";
import PayrollPendingTable from "./PayrollPendingTable";
import { PAYROLL_REASONS, PAYROLL_RULE_ISSUES, duration } from "./payrollPresentation";
import { compensationText } from "@/lib/employmentLabels";

export default function PayrollWorker({ worker, month }) {
  return <article aria-label={worker.full_name} className="space-y-2 border-t border-warm-line pt-4">
    <PayrollSummary summary={worker} title={`${worker.full_name} · ${month}`} />
    <p className="px-1 text-xs text-muted-foreground">סוג שכר בתקופה: <span className="font-semibold text-foreground">{compensationText(worker.employment)}</span> · סוג השכר אינו קובע זכאות לשעות נוספות</p>
    {worker.review_weeks.length > 0 && <details className="rounded-xl bg-cream-deep/65 px-4 py-2.5 text-xs">
      <summary className="cursor-pointer font-semibold">נדרש בירור · {worker.review_weeks.length} שבועות</summary>
      <ul className="mt-2 space-y-2">{worker.review_weeks.map(({ week, reasons, affected, arrangement_issue, unresolved_ms, holiday_ms }) => <li key={week}>
        <b>{fmtDay(week)} – {fmtDay(addDays(week, 6))}</b>
        {!!unresolved_ms && <span> · שעות מאומתות ללא סיווג: <bdi>{duration(unresolved_ms)}</bdi></span>}
        {!!holiday_ms && <span> · שעות חג: <bdi>{duration(holiday_ms)}</bdi></span>}
        {reasons.map((reason) => <p key={reason}>{(reason === "ARRANGEMENT" && PAYROLL_RULE_ISSUES[arrangement_issue]) || PAYROLL_REASONS[reason]}
          {affected?.[reason]?.length ? ` (${affected[reason].map(fmtDay).join(", ")})` : ""}</p>)}
      </li>)}</ul>
    </details>}
    {worker.export_indicator_review && <details className="rounded-xl bg-cream-deep/65 px-4 py-2.5 text-xs">
      <summary className="cursor-pointer font-semibold">בירור זכאות לתוספות חוזיות</summary>
      {!!worker.export_indicator_review.yomit.length && <p className="mt-2">YOMIT: לא הוגדר כלל מאומת לקביעת יום מזכה ({worker.export_indicator_review.yomit.map(fmtDay).join(", ")}).</p>}
      {!!worker.export_indicator_review.night.length && <p className="mt-2">NIGHT: יש לבדוק את כלל תוספת הלילה או חפיפת הרשומות ({worker.export_indicator_review.night.map(fmtDay).join(", ")}).</p>}
    </details>}
    {worker.days.length > 0 && <PayrollDailyTable days={worker.days} />}
    {worker.pending.length > 0 && <PayrollPendingTable requests={worker.pending} />}
    {!worker.days.length && !worker.pending.length && <p className="px-4 py-2 text-sm text-muted-foreground">אין רשומות נוכחות לעובד בחודש זה.</p>}
  </article>;
}