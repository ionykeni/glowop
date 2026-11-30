import { localDateOf } from './workScheduleReport.js';
import { inMonth, validDate } from './payrollHoursCalendar.js';
import { konanDuties } from './payrollKonan.js';

const covers = (a, date) => a.effective_from <= date && (!a.effective_through || a.effective_through >= date);

// The public hours payload gets only derived counters and a pricing-basis flag, never contract rates or rule inputs.
// NIGHT = confirmed כוננות duties (manager designation), one per duty, never derived from clock times.
export function attachPayrollExportIndicators(workers, arrangements, range) {
  const byWorker = new Map();
  for (const a of arrangements) {
    if (!byWorker.has(a.worker_profile_id)) byWorker.set(a.worker_profile_id, []);
    byWorker.get(a.worker_profile_id).push(a);
  }
  for (const worker of workers) {
    const rows = byWorker.get(worker.id) || [], sessions = new Map(), yomitDays = new Set();
    const counted = new Set(konanDuties(worker, range).values());
    for (const day of worker.days) for (const r of day.rows) {
      if (r.kind !== 'verified') continue;
      if (!sessions.has(r.id)) sessions.set(r.id, []);
      sessions.get(r.id).push({ date: day.date, r });
    }
    for (const [id, slices] of sessions) {
      const { r: { start_at, end_at } } = slices[0];
      const start = Date.parse(start_at), end = Date.parse(end_at);
      if (!Number.isFinite(start) || !(end > start)) continue;
      const date = localDateOf(start);
      if (!validDate(date)) continue;
      const night = inMonth(date, range) ? Number(counted.has(id)) : null;
      const matches = rows.filter((a) => covers(a, date));
      const unknownYomit = inMonth(date, range) && matches.length === 1 && matches[0].compensation_type === 'DAILY';
      if (unknownYomit) yomitDays.add(date);
      for (const { date: day, r } of slices) {
        const basis = rows.filter((x) => covers(x, day));
        r.export_indicators = { night, night_unresolved: false, yomit_unresolved: unknownYomit,
          hourly_basis: basis.length === 1 && basis[0].compensation_type === 'HOURLY' };
      }
    }
    if (yomitDays.size) worker.export_indicator_review = { night: [], yomit: [...yomitDays] };
  }
}