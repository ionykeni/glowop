// Read views for the attendance module. Planned shifts are read for context only and never modified.
import { localToUtcMs, localDateOf, localTimeOf, addDays, weekStartOf, isDate } from './workScheduleReport.js';
import { presentRecord, isId } from './attendancePolicy.js';
import { buildAttendanceTotals } from './attendanceReport.js';
import { closeIfExpired } from './attendanceSession.js';
import { openRequestsByRecord, openRequests, presentRequest, OPEN_STATUSES } from './attendanceRequests.js';
import { buildComparison } from './attendanceComparison.js';

// Employee views mark records that have a correction request awaiting manager approval.
const withPending = (list, open) => list.map((r) => ({ ...r, pending_request: open[r.id] || null }));

const DAY = 86400000;
const bad = (status, error) => ({ status, error });
const LIMIT = 1000;
const DISCLAIMER = 'שעות בפועל לפי שעון הנוכחות בלבד. שעות שנסגרו אוטומטית מוצגות בנפרד ואינן שעות מאושרות. אין כאן חישובי שכר.';

// Records whose interval may intersect the local dates [startDate, endDate] (a session lasts at most 24h).
async function recordsInRange(db, startDate, endDate, extra, now) {
  const from = localToUtcMs(startDate), to = localToUtcMs(addDays(endDate, 1));
  const rows = await db.AttendanceRecord.filter({ ...extra, effective_start_at: { $gte: new Date(from - DAY).toISOString(), $lt: new Date(to).toISOString() } }, 'effective_start_at', LIMIT);
  const inRange = rows.filter((r) => {
    if (r.status === 'ARCHIVED') return false; // removed by a controlled reset: never shown or counted
    const end = r.status === 'ACTIVE' ? Math.min(now, Date.parse(r.auto_close_due_at)) : Date.parse(r.effective_end_at || r.effective_start_at);
    return Date.parse(r.effective_start_at) < to && Math.max(end, Date.parse(r.effective_start_at) + 1) > from;
  });
  return { rows: inRange, limited: rows.length >= LIMIT };
}

// Published, PLANNED shifts (context only). Night on-call is not work time in the existing schedule rules.
// Assigned shifts that are PLANNED now and belong to a schedule that is PUBLISHED now (current data, no history).
async function publishedPlanned(db, date, workerId, sort, limit) {
  const shifts = (await db.WorkShift.filter({ date, status: 'PLANNED', ...(workerId ? { worker_id: workerId } : {}) }, sort, limit)).filter((s) => s.worker_id);
  const ids = [...new Set(shifts.map((s) => s.work_schedule_id).filter(Boolean))];
  const published = new Set((ids.length ? await db.WorkSchedule.filter({ id: { $in: ids } }) : []).filter((s) => s.status === 'PUBLISHED').map((s) => s.id));
  return shifts.filter((s) => published.has(s.work_schedule_id));
}

async function plannedShifts(db, date, workerId) {
  return (await publishedPlanned(db, date, workerId, 'start_time', 300)).map((s) => ({
    id: s.id, worker_id: s.worker_id, worker_name: s.worker_name || '', row_type: s.row_type, row_label: s.row_label || '', start_time: s.start_time || '', end_time: s.end_time || '',
  }));
}

const callerView = (caller) => ({ name: caller.actorName, is_manager: caller.access.isManager, can_clock: caller.access.canClock });

// Auto-closed records still awaiting a manager decision (any age, including historical ones).
const REVIEW_LIMIT = 500;
const REVIEW_REASON = 'נסגרה אוטומטית לאחר 13 שעות — שעת היציאה בפועל לא נרשמה. השעות אינן מאומתות עד להחלטת מנהל.';
const unresolvedAutoClosed = (db) => db.AttendanceRecord.filter({ status: 'AUTO_CLOSED', needs_review: true }, '-effective_start_at', REVIEW_LIMIT);

export async function reviewQueue(db, caller, now = new Date()) {
  if (!caller.access.isManager) return bad(403, 'זמין למנהלים בלבד');
  const [rows, open] = await Promise.all([unresolvedAutoClosed(db), openRequests(db)]);
  const withRequest = new Set(open.map((r) => r.attendance_record_id).filter(Boolean));
  return {
    items: rows.map((r) => ({ ...presentRecord(r, now.getTime()), auto_closed_at: r.auto_closed_at || null, review_reason: REVIEW_REASON, has_open_request: withRequest.has(r.id) })),
    limited: rows.length >= REVIEW_LIMIT,
  };
}

export async function myStatus(db, caller, now = new Date()) {
  const [openAll, review] = caller.access.isManager ? await Promise.all([openRequests(db), unresolvedAutoClosed(db)]) : [[], []];
  // One actionable item per record: an auto-closed shift that also has an open employee request is counted once.
  const withRequest = new Set(openAll.map((r) => r.attendance_record_id).filter(Boolean));
  const base = { server_now: now.toISOString(), caller: callerView(caller), pending_requests: openAll.length, review_count: review.length,
    actionable_count: openAll.length + review.filter((r) => !withRequest.has(r.id)).length };
  if (!caller.access.canClock) return base;
  const workerId = caller.profile.id;
  let active = await db.AttendanceRecord.filter({ worker_profile_id: workerId, status: 'ACTIVE' }, 'effective_start_at', 5);
  const closed = await Promise.all(active.map((r) => closeIfExpired(db, r, now)));
  if (closed.some(Boolean)) active = await db.AttendanceRecord.filter({ worker_profile_id: workerId, status: 'ACTIVE' }, 'effective_start_at', 5);
  const today = localDateOf(now.getTime());
  const [{ rows }, planned, open] = await Promise.all([recordsInRange(db, today, today, { worker_profile_id: workerId }, now.getTime()), plannedShifts(db, today, workerId), openRequestsByRecord(db, workerId)]);
  return {
    ...base, today, active: active[0] ? presentRecord(active[0], now.getTime()) : null,
    today_records: withPending(rows.filter((r) => r.status !== 'VOIDED' && r.status !== 'ACTIVE').map((r) => presentRecord(r, now.getTime())).reverse(), open),
    planned_today: planned,
  };
}

function monthRange(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month || '')) || !isDate(`${month}-01`)) return null;
  const [y, m] = month.split('-').map(Number);
  return { start: `${month}-01`, end: `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` };
}

export async function myMonth(db, caller, month, now = new Date()) {
  if (!caller.access.canClock) return bad(403, 'אין פרופיל עובד פעיל');
  const range = monthRange(month);
  if (!range) return bad(400, 'חודש לא תקין');
  const [{ rows, limited }, open] = await Promise.all([recordsInRange(db, range.start, range.end, { worker_profile_id: caller.profile.id }, now.getTime()), openRequestsByRecord(db, caller.profile.id)]);
  // Totals come from attendance records only: pending requests never change them.
  const totals = buildAttendanceTotals(rows, range.start, range.end, now.getTime());
  return { month, ...range, records: withPending(rows.map((r) => presentRecord(r, now.getTime())).reverse(), open), totals: totals.workers[0] || null, limited };
}

export async function recordAudit(db, caller, recordId, now = new Date()) {
  if (!isId(recordId)) return bad(400, 'חסר מזהה רשומה');
  if (!caller.access.isManager && !caller.profile?.id) return bad(403, 'אין הרשאה');
  const rec = caller.access.isManager ? await db.AttendanceRecord.get(recordId).catch(e => e?.status === 404 ? null : Promise.reject(e))
    : (await db.AttendanceRecord.filter({ id: recordId, worker_profile_id: caller.profile.id }, 'created_date', 1))[0];
  if (!rec) return bad(404, 'הרשומה לא נמצאה');
  const [rows, reqTarget, reqCreated] = await Promise.all([
    db.AttendanceCorrection.filter({ attendance_record_id: rec.id }, 'corrected_at', 200),
    db.AttendanceCorrectionRequest.filter({ attendance_record_id: rec.id }, 'requested_at', 100),
    db.AttendanceCorrectionRequest.filter({ applied_record_id: rec.id, request_type: 'ADD' }, 'requested_at', 5),
  ]);
  return {
    requests: [...reqCreated, ...reqTarget].map((r) => presentRequest(r)),
    record: presentRecord(rec, now.getTime()),
    original: { clock_in_at: rec.clock_in_at || null, clock_out_at: rec.clock_out_at || null, auto_closed_at: rec.auto_closed_at || null, source: rec.source || 'CLOCK' },
    corrections: rows.filter((c) => caller.access.isManager || c.state === 'APPLIED').map((c) => ({
      id: c.id, change_type: c.change_type, state: c.state, corrected_at: c.corrected_at, corrected_by_name: c.corrected_by_name, by_manager: !!c.by_manager,
      original_start_at: c.original_start_at || null, original_end_at: c.original_end_at || null, original_status: c.original_status || null,
      corrected_start_at: c.corrected_start_at || null, corrected_end_at: c.corrected_end_at || null, corrected_status: c.corrected_status || null, note: c.note || '',
      requested_by_name: c.requested_by_name || null, from_request: !!c.source_request_id,
    })),
  };
}

const activeWorkers = async (db) => (await db.WorkerProfile.filter({ is_active: true }, 'full_name', 500)).map((w) => ({ id: w.id, full_name: w.full_name || '' }));

export async function managerDay(db, caller, { date, worker_id } = {}, now = new Date()) {
  if (!caller.access.isManager) return bad(403, 'זמין למנהלים בלבד');
  const today = localDateOf(now.getTime());
  const day = isDate(date) ? date : today;
  const filter = isId(worker_id) ? { worker_profile_id: worker_id } : {};
  const [{ rows, limited }, planned, workers] = await Promise.all([recordsInRange(db, day, day, filter, now.getTime()), plannedShifts(db, day, filter.worker_profile_id), activeWorkers(db)]);
  const records = rows.map((r) => presentRecord(r, now.getTime()));
  const present = new Set(rows.filter((r) => r.status !== 'VOIDED').map((r) => r.worker_profile_id));
  const nowTime = localTimeOf(now.getTime());
  const missing = day > today ? [] : planned.filter((s) => s.row_type !== 'NIGHT_ON_CALL' && !present.has(s.worker_id) && (day < today || !s.start_time || s.start_time <= nowTime));
  const totals = buildAttendanceTotals(rows, day, day, now.getTime());
  const by = (k) => records.filter((r) => r.display_status === k);
  return {
    date: day, today, limited, workers, totals: totals.workers, team: totals.team,
    sections: { active: by('ACTIVE'), needs_review: by('NEEDS_REVIEW'), corrected: by('CORRECTED'), finished: by('NORMAL'), voided: by('VOIDED') },
    missing,
  };
}

export async function attendanceReport(db, caller, { period, start, worker_id } = {}, now = new Date()) {
  if (!caller.access.isManager) return bad(403, 'זמין למנהלים בלבד');
  let range;
  if (period === 'week') {
    if (!isDate(start) || weekStartOf(start) !== start) return bad(400, 'תחילת שבוע חייבת להיות יום ראשון');
    range = { start, end: addDays(start, 6) };
  } else if (period === 'month') {
    range = monthRange(String(start || '').slice(0, 7));
    if (!range || start !== range.start) return bad(400, 'חודש לא תקין');
  } else return bad(400, 'סוג תקופה לא תקין');
  const filter = isId(worker_id) ? { worker_profile_id: worker_id } : {};
  // Planned side: recomputed from the current published schedule on every request (the day before covers overnight shifts).
  const [{ rows, limited }, workers, shifts, open] = await Promise.all([
    recordsInRange(db, range.start, range.end, filter, now.getTime()), activeWorkers(db),
    publishedPlanned(db, { $gte: addDays(range.start, -1), $lte: range.end }, filter.worker_profile_id, 'date', 5000),
    db.AttendanceCorrectionRequest.filter({ ...filter, status: { $in: OPEN_STATUSES }, local_date: { $gte: range.start, $lte: range.end } }, 'requested_at', 500),
  ]);
  const totals = buildAttendanceTotals(rows, range.start, range.end, now.getTime());
  const cmp = buildComparison({ shifts, records: rows, requests: open, start: range.start, end: range.end, nowMs: now.getTime() });
  const names = Object.fromEntries(workers.map((w) => [w.id, w.full_name]));
  const actual = Object.fromEntries(totals.workers.map((w) => [w.worker_id, w]));
  const empty = { verified_minutes: 0, unverified_minutes: 0, active_minutes: 0, session_count: 0, auto_closed_count: 0, corrected_count: 0, days: [] };
  const list = Object.entries(cmp).filter(([id, c]) => actual[id] || c.shifts.length)
    .map(([id, { worker_name, ...comparison }]) => ({ ...(actual[id] || { worker_id: id, worker_name: names[id] || worker_name, ...empty }), comparison }))
    .sort((a, b) => a.worker_name.localeCompare(b.worker_name, 'he'));
  const teamCmp = {};
  for (const k of ['planned_minutes', 'planned_to_date_minutes', 'planned_shift_count', 'recorded_count', 'no_record_count', 'review_count', 'pending_count', 'extra_verified_minutes']) {
    teamCmp[k] = list.reduce((t, w) => t + w.comparison[k], 0);
  }
  return {
    period, ...range, basis: 'ACTUAL_ATTENDANCE', disclaimer: DISCLAIMER, workers: list, team: { ...totals.team, comparison: teamCmp },
    planned_basis: 'CURRENT_PUBLISHED_SCHEDULE', generated_at: now.toISOString(), workers_list: workers, limited, timezone: 'Asia/Jerusalem',
  };
}