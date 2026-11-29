import { fmtDay, fmtTime, fmtMinutes, localDate } from "@/lib/attendanceFormat";

const Field = ({ label, children }) => (
  <div className="rounded-2xl bg-cream/70 px-3 py-2">
    <dt className="text-[11px] text-muted-foreground">{label}</dt>
    <dd className="text-sm font-semibold tabular-nums" dir="ltr">{children}</dd>
  </div>
);

export default function ReviewDetails({ item }) {
  const nextDay = item.end_at && localDate(item.end_at) !== item.local_date;
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-bold">{item.worker_name}</p>
        <p className="text-xs text-muted-foreground">{fmtDay(item.local_date)}</p>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Field label="כניסה מקורית">{fmtTime(item.original_clock_in_at || item.start_at)}</Field>
        <Field label="סגירה אוטומטית">{fmtTime(item.end_at)}{nextDay ? " (+1)" : ""}</Field>
        <Field label="משך">{fmtMinutes(item.worked_minutes)}</Field>
      </dl>
      <p className="text-xs text-red-700">{item.review_reason}</p>
    </div>
  );
}