import { localDateOf } from './workScheduleReport.js';
import { inMonth, validDate } from './payrollHoursCalendar.js';
import { countedKonanDates } from './payrollKonan.js';
import { workdays } from './payrollWorkdays.js';

const covers = (a, date) => a.effective_from <= date && (!a.effective_through || a.effective_through >= date);

// The public hours payload gets only derived counters and a pricing-basis flag, never contract rates or rule inputs.
// NIGHT = published-schedule Konan duties: 1 on the first session of the duty date; a duty without attendance is
// listed in worker.konan_orphans so the export can still show it (never derived from clock times).
// YOMIT / operational SHABBAT = one per workday anchor (continuations and same-day sessions count once).
export function attachPayrollExportIndicators(workers, arrangements, range) {
  const byWorker = new Map();
  for (const a of arrangements) {
    if (!byWorker.has(a.worker_profile_id)) byWorker.set(a.worker_profile_id, []);
    byWorker.get(a.worker_profile_id).push(a);
  }
  for (const worker of workers) {
    const rows = byWorker.get(worker.id) || [], sessions = new Map(), yomitDays = new Set();
    const duties = new Set(countedKonanDates(worker, range)), nightIds = new Set();
    const wd = workdays(worker, range);
    for (const day of worker.days) for (const r of day.rows) {
      if (r.kind !== 'verified') continue;
      if (!sessions.has(r.id)) sessions.set(r.id, []);
      sessions.get(r.id).push({ date: day.date, r });
    }
    const ordered = [...sessions.entries()].sort(([, a], [, b]) => Date.parse(a[0].r.start_at) - Date.parse(b[0].r.start_at));
    const usedDuty = new Set();
    for (const [id, slices] of ordered) {
      const { r: { start_at, end_at } } = slices[0];
      const start = Date.parse(start_at), end = Date.parse(end_at);
      if (!Number.isFinite(start) || !(end > start)) continue;
      const date = localDateOf(start);
      if (!validDate(date)) continue;
      const isDuty = inMonth(date, range) && duties.has(date) && !usedDuty.has(date);
      if (isDuty) { usedDuty.add(date); nightIds.add(id); }
      const night = inMonth(date, range) ? Number(isDuty) : null;
      const matches = rows.filter((a) => covers(a, date));
      const unknownYomit = inMonth(date, range) && matches.length === 1 && matches[0].compensation_type === 'DAILY' && !String(matches[0].daily_work_definition || '').trim();
      if (unknownYomit) yomitDays.add(date);
      for (const { date: day, r } of slices) {
        const basis = rows.filter((x) => covers(x, day));
        r.export_indicators = { night, night_unresolved: false, yomit_unresolved: unknownYomit,
          hourly_basis: basis.length === 1 && basis[0].compensation_type === 'HOURLY' };
      }
    }
    worker.konan_count = duties.size;
    worker.konan_orphans = [...duties].filter((d) => !usedDuty.has(d)).sort();
    worker.workday = { yomit_ids: wd.yomit_ids, shabbat_ids: wd.shabbat_ids, night_ids: [...nightIds], continuation_ids: wd.continuation_ids };
    if (yomitDays.size) worker.export_indicator_review = { night: [], yomit: [...yomitDays] };
  }
}