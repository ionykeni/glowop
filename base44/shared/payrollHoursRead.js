import { canManageAttendance } from './attendanceAuth.js';
import { resolveCaller } from './workforceAuth.js';
import { iso, payrollRange } from './payrollHoursCalendar.js';
import { buildPayrollHoursReport } from './payrollHoursReport.js';
import { employmentForMonth, configStatus } from './employmentPolicy.js';
import { addDays } from './workScheduleReport.js';
import { attachPayrollExportIndicators } from './payrollExportIndicators.js';
import { scheduledKonanDuties } from './payrollKonan.js';
import { derivedHoursArrangements, mergeHoursRules } from './payrollHoursRules.js';

// Only non-monetary fields ever leave the confidential employment entity through this report.
const publicEmployment = (a) => ({ worker_profile_id: a.worker_profile_id, status: a.status, effective_from: a.effective_from,
  effective_through: a.effective_through, compensation_type: a.compensation_type, config_status: configStatus(a) });

export class PayrollScopeError extends Error {}
async function readRows(entity, query, limit) {
  const rows = new Map();
  const seen = new Set();
  let cursor;
  do {
    const page = await entity.filter(query, { sort: 'id', limit: 200, ...(cursor ? { cursor } : {}) });
    for (const row of page.items) rows.set(row.id, row);
    if (!page.has_more) return [...rows.values()];
    if (rows.size >= limit) throw new PayrollScopeError('הדוח חורג ממגבלת התצוגה; יש לבחור עובד אחד. לא הופק דוח חלקי.');
    if (!page.next_cursor || seen.has(page.next_cursor)) throw new Error('Invalid payroll report cursor');
    cursor = page.next_cursor;
    seen.add(cursor);
  } while (cursor);
}

// Read only the latest applied audit entry for each corrected record, in bounded batches.
async function linkedRows(entity, ids, extra = {}) {
  const keys = [...new Set(ids.filter(Boolean))];
  const rows = [];
  for (let i = 0; i < keys.length; i += 750) {
    const batch = keys.slice(i, i + 750);
    const pages = Array.from({ length: Math.ceil(batch.length / 150) }, (_, n) =>
      readRows(entity, { ...extra, id: { $in: batch.slice(n * 150, (n + 1) * 150) } }, 200));
    rows.push(...(await Promise.all(pages)).flat());
  }
  return rows;
}

// Shared loader for the general hours report and the confidential pay-preparation view.
// Returns the non-monetary report plus raw employment rows; callers decide what may leave the server.
export async function loadPayrollData(db, body, now) {
  const month = body?.month, workerId = body?.worker_id;
  const range = payrollRange(month);
  const validWorker = workerId == null || (typeof workerId === 'string' && /^[0-9a-f]{24}$/i.test(workerId));
  if (!range || !validWorker) return { error: 'יש לבחור חודש ועובד תקינים', status: 400 };
  const scope = workerId ? { worker_profile_id: workerId } : {};
  const lo = iso(range.lower), hi = iso(range.upper);
  const [records, requests, explicitRules, profiles, employmentRows, holidays] = await Promise.all([
    readRows(db.AttendanceRecord, { ...scope, status: { $nin: ['VOIDED', 'ARCHIVED'] }, $or: [
      { effective_start_at: { $gte: lo, $lt: hi } },
      { effective_start_at: { $lt: lo }, effective_end_at: { $gt: lo } },
      { status: 'ACTIVE', effective_start_at: { $lt: lo }, auto_close_due_at: { $gt: lo } },
      { local_date: { $gte: range.from, $lte: range.through } },
    ] }, 4000),
    // Open requests can move a record from a date outside the report into it or vice versa.
    readRows(db.AttendanceCorrectionRequest, { ...scope, status: { $in: ['PENDING', 'APPROVING'] } }, 2000),
    readRows(db.PayrollHoursArrangement, { ...scope, effective_from: { $lte: range.through }, effective_through: { $gte: range.from } }, 2000),
    readRows(db.WorkerProfile, workerId ? { id: workerId } : {}, 2000),
    // Through the end of the last report week: classification of a week needs every arrangement touching it.
    readRows(db.EmploymentArrangement, { ...scope, status: 'ACTIVE', effective_from: { $lte: range.through } }, 4000),
    // Listed holidays only block automatic classification of their week (never priced from this list).
    readRows(db.HousekeepingHoliday, { date: { $gte: range.from, $lte: addDays(range.through, 1) } }, 500),
  ]);
  const arrangements = mergeHoursRules(explicitRules,
    derivedHoursArrangements(employmentRows, range, holidays.filter((h) => h.is_active !== false).map((h) => h.date)));
  const employment = employmentForMonth(employmentRows.map(publicEmployment), range);
  const report = buildPayrollHoursReport({ records, requests, arrangements, profiles, employment, workerId, range, now: now.getTime() });
  if (workerId && !report.workers.length) return { error: 'העובד לא נמצא', status: 404 };
  const byRecord = new Map(records.map((r) => [r.id, r.last_correction_id]));
  const rows = report.workers.flatMap((w) => w.days.flatMap((d) => d.rows.filter((r) => r.corrected)));
  const audits = await linkedRows(db.AttendanceCorrection, rows.map((r) => byRecord.get(r.id)), { state: 'APPLIED' });
  const auditById = new Map(audits.map((a) => [a.id, a]));
  const decisions = await linkedRows(db.AttendanceCorrectionRequest, audits.map((a) => a.source_request_id), { status: 'APPROVED' });
  const decisionById = new Map(decisions.map((d) => [d.id, d]));
  for (const row of rows) {
    const audit = auditById.get(byRecord.get(row.id));
    if (!audit || audit.attendance_record_id !== row.id) continue;
    if (audit.source_request_id) {
      const decision = decisionById.get(audit.source_request_id);
      row.employee_note = audit.note || null;
      if (decision?.applied_correction_id === audit.id) row.manager_note = decision.decision_note || null;
    } else {
      const systemNote = audit.original_status === 'AUTO_CLOSED' && audit.note === 'אושרו 13 שעות עבודה';
      row.manager_note = systemNote ? null : audit.note || null;
    }
  }
  // Konan = published NIGHT_ON_CALL schedule rows (never attendance), minus audited "not performed" exceptions.
  const shifts = await readRows(db.WorkShift, { ...(workerId ? { worker_id: workerId } : {}), row_type: 'NIGHT_ON_CALL', status: 'PLANNED',
    date: { $gte: range.first, $lt: range.next } }, 4000);
  const scheduleIds = [...new Set(shifts.map((s) => s.work_schedule_id).filter(Boolean))];
  const [schedules, exceptions] = await Promise.all([linkedRows(db.WorkSchedule, scheduleIds),
    shifts.length ? readRows(db.KonanDutyException, { state: 'ACTIVE', date: { $gte: range.first, $lt: range.next } }, 2000) : []]);
  const duties = scheduledKonanDuties(shifts, schedules, exceptions, range);
  for (const w of report.workers) w.konan_duties = duties.get(w.id) || [];
  attachPayrollExportIndicators(report.workers, employmentRows, range);
  return { report: { ...report, month, worker_id: workerId || null, generated_at: now.toISOString(), payroll_ready: false }, range, profiles, employmentRows };
}

export async function servePayrollHours(base44, req, now = new Date()) {
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
  if (!req.headers.get('Authorization')) return Response.json({ error: 'נדרשת התחברות' }, { status: 401 });
  const caller = await resolveCaller(base44);
  if (caller.error) return caller.error;
  if (!canManageAttendance(caller)) return Response.json({ error: 'דוח שעות לשכר זמין למנהלים בלבד' }, { status: 403 });
  const body = await req.json().catch(() => null);
  const db = base44.asServiceRole.entities;
  try {
    if (body?.action === 'directory') {
      const workers = (await readRows(db.WorkerProfile, {}, 4000)).map((p) => ({ id: p.id, full_name: p.full_name || 'עובד ללא שם' }));
      workers.sort((a, b) => a.full_name.localeCompare(b.full_name, 'he'));
      return Response.json({ workers }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const data = await loadPayrollData(db, body, now);
    if (data.error) return Response.json({ error: data.error }, { status: data.status });
    return Response.json(data.report, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof PayrollScopeError) return Response.json({ error: error.message }, { status: 422 });
    throw error;
  }
}