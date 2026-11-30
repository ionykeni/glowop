import { localDateOf } from './workScheduleReport.js';
import { inMonth } from './payrollHoursCalendar.js';

// Sessions belong to the same duty when they start on the duty's date or within this gap after its previous session
// (e.g. 21:00–23:00 and a 03:00 call-out are one overnight duty; consecutive nights are separate duties).
const SAME_DUTY_GAP_MS = 8 * 3_600_000;

// כוננות (Konan): duties are built only from verified, manager-designated sessions — never inferred from clock times.
// Each duty counts once, in the month of its first session's Israel-local start date.
// Returns Map(duty date -> counted session id) for duties starting in the report month.
export function konanDuties(worker, range) {
  const sessions = new Map();
  for (const day of worker.days) for (const r of day.rows) if (r.kind === 'verified' && r.konan && r.start_at && r.end_at) sessions.set(r.id, r);
  const ordered = [...sessions.values()].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at) || a.id.localeCompare(b.id));
  const duties = new Map();
  let duty = null;
  for (const r of ordered) {
    const start = Date.parse(r.start_at), date = localDateOf(start);
    if (!duty || (date !== duty.date && start - duty.end >= SAME_DUTY_GAP_MS)) {
      duty = { date, end: 0 };
      if (inMonth(date, range)) duties.set(date, r.id);
    }
    duty.end = Math.max(duty.end, Date.parse(r.end_at));
  }
  return duties;
}