import { duration } from "@/components/attendance/payrollPresentation";
import { money } from "./payPrepLabels";

// Transparent reconciliation of the fixed global-overtime component against overtime actually worked.
export default function GlobalOvertimeCheck({ p }) {
  if (p.global_component == null) return null;
  return (
    <div className="space-y-0.5 rounded-xl bg-cream/70 px-3 py-2 text-xs">
      <p><b>שכר חוזי:</b> בסיס {money(p.contract_total - p.global_component)} + רכיב גלובלי קבוע {money(p.global_component)} = <b>{money(p.contract_total)}</b> לחודש</p>
      {p.global_checks.map((c, i) => (
        <p key={i}>
          שעות נוספות בפועל {duration(c.overtime_ms)}{c.covered_hours != null ? ` (הרכיב מכסה עד ${c.covered_hours} ש׳)` : " (כיסוי לא תועד)"} ·
          שווי לפי {money(c.hourly_rate)} לשעה: {money(c.actual_value)} · רכיב גלובלי: {money(c.component)} ·
          {c.difference > 0 ? <b className="text-amber-900"> הפרש לתשלום: {money(c.difference)}</b> : " הרכיב מכסה את שווי השעות – אין הפרש"}
        </p>
      ))}
    </div>
  );
}