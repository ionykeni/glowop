import { inMonth } from './payrollHoursCalendar.js';

// כוננות (Konan) source of truth = the PUBLISHED work schedule, never attendance clock data.
// A duty is a WorkShift with row_type NIGHT_ON_CALL, status PLANNED, an assigned worker, in a PUBLISHED schedule,
// dated (Israel-local) inside the report month. One duty per worker per date (duplicate rows never pay twice).
// The parent evening shift is never counted — only the NIGHT_ON_CALL row itself.
// An ACTIVE KonanDutyException ("not performed") keeps the duty visible but excluded, with its reason.
export function scheduledKonanDuties(shifts, schedules, exceptions, range) {
  const published = new Set(schedules.filter((s) => s.status === 'PUBLISHED').map((s) => s.id));
  const excluded = new Map(exceptions.filter((e) => e.state === 'ACTIVE').map((e) => [e.shift_id, e]));
  const byWorker = new Map();
  const ordered = [...shifts].sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
  for (const s of ordered) {
    if (s.row_type !== 'NIGHT_ON_CALL' || s.status !== 'PLANNED' || !s.worker_id || !published.has(s.work_schedule_id) || !inMonth(s.date, range)) continue;
    const list = byWorker.get(s.worker_id) || [];
    if (list.some((d) => d.date === s.date)) continue;
    const ex = excluded.get(s.id);
    list.push({ date: s.date, shift_id: s.id, excluded: !!ex, ...(ex ? { reason: ex.reason, excluded_by: ex.created_by_name, excluded_at: ex.created_at } : {}) });
    byWorker.set(s.worker_id, list);
  }
  return byWorker;
}

// Counted duty dates for a worker (excluded duties are not paid).
export const countedKonanDates = (worker, range) => (worker.konan_duties || []).filter((d) => !d.excluded && inMonth(d.date, range)).map((d) => d.date);