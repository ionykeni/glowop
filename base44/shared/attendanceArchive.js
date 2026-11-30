// Controlled, reversible attendance reset. Works ONLY on an explicit list of approved record ids (never "all of a
// month"). Archiving sets status ARCHIVED and keeps the previous status; a batch row keeps a full snapshot of the
// records and of their correction / request history (which is never modified). Restore puts the previous status back.
import { withLeaseLock } from './leaseLock.js';
import { findOverlap, isId, isRequestId } from './attendancePolicy.js';

export const ARCHIVED = 'ARCHIVED';
const MAX = 100, DAY = 86_400_000;
const bad = (status, error, extra = {}) => ({ status, error, ...extra });
const OPEN = ['PENDING', 'APPROVING'];

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function parseIds(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX || !ids.every(isId)) return null;
  return new Set(ids).size === ids.length ? [...ids].sort() : null;
}

async function gather(db, ids) {
  const [records, corrections, byTarget, byApplied] = await Promise.all([
    db.AttendanceRecord.filter({ id: { $in: ids } }, 'effective_start_at', MAX),
    db.AttendanceCorrection.filter({ attendance_record_id: { $in: ids } }, 'corrected_at', 2000),
    db.AttendanceCorrectionRequest.filter({ attendance_record_id: { $in: ids } }, 'requested_at', 1000),
    db.AttendanceCorrectionRequest.filter({ applied_record_id: { $in: ids } }, 'requested_at', 1000),
  ]);
  const requests = [...new Map([...byTarget, ...byApplied].map((r) => [r.id, r])).values()];
  return { records, corrections, requests };
}

// Read-only preview of exactly these ids. The fingerprint changes whenever any of the records changes.
export async function buildPreview(db, ids, data) {
  const { records, corrections, requests } = data || await gather(db, ids);
  const found = new Set(records.map((r) => r.id));
  const missing = ids.filter((id) => !found.has(id));
  const already = records.filter((r) => r.status === ARCHIVED).map((r) => r.id);
  const open = requests.filter((q) => OPEN.includes(q.status));
  const active = records.filter((r) => r.status === 'ACTIVE');
  const blocking = [
    ...(missing.length ? [`רשומות לא נמצאו: ${missing.join(', ')}`] : []),
    ...(already.length ? [`רשומות כבר בארכיון: ${already.join(', ')}`] : []),
    ...(open.length ? [`יש ${open.length} בקשות תיקון פתוחות — יש להחליט עליהן לפני הארכוב`] : []),
  ];
  const linked = (id) => ({
    corrections: corrections.filter((c) => c.attendance_record_id === id).length,
    requests: requests.filter((q) => q.attendance_record_id === id || q.applied_record_id === id).length,
  });
  const rows = records.map((r) => ({
    id: r.id, worker_profile_id: r.worker_profile_id, worker_name: r.worker_name_snapshot || '', local_date: r.local_date || null,
    status: r.status, source: r.source || 'CLOCK', start_at: r.effective_start_at, end_at: r.effective_end_at || null,
    worked_minutes: r.status === 'VOIDED' || r.status === 'ACTIVE' ? 0 : r.worked_minutes || 0, ...linked(r.id),
  }));
  const employees = new Map();
  for (const r of rows) {
    const e = employees.get(r.worker_profile_id) || { worker_profile_id: r.worker_profile_id, worker_name: r.worker_name, records: 0, counted: 0, voided: 0, active: 0, verified_minutes: 0 };
    e.records += 1;
    if (r.status === 'VOIDED') e.voided += 1; else if (r.status === 'ACTIVE') e.active += 1; else if (r.status !== ARCHIVED) { e.counted += 1; e.verified_minutes += r.worked_minutes; }
    employees.set(r.worker_profile_id, e);
  }
  const count = (s) => records.filter((r) => r.status === s).length;
  const fingerprint = await sha256(JSON.stringify([...records].sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => [r.id, r.status, r.effective_start_at, r.effective_end_at || null, r.updated_date || null, r.correction_count || 0])));
  return {
    count: records.length, record_ids: ids, fingerprint, records: rows, employees: [...employees.values()],
    totals: { closed: count('CLOSED'), auto_closed: count('AUTO_CLOSED'), active: active.length, voided: count('VOIDED') },
    linked: { corrections: corrections.length, requests: requests.length, open_requests: open.length },
    active_record_ids: active.map((r) => r.id),
    warnings: active.map((r) => `${r.worker_name_snapshot || r.worker_profile_id}: משמרת פתוחה מ-${r.effective_start_at} — ארכוב יסיר את הכניסה הפעילה והעובד/ת יוכל/תוכל להחתים כניסה מחדש`),
    blocking, ok: blocking.length === 0,
  };
}

// Holds the per-worker attendance lock of every worker (sorted, so concurrent batches cannot deadlock).
async function withWorkerLocks(db, workerIds, fn) {
  const ids = [...new Set(workerIds)].sort();
  const run = async (i) => {
    if (i === ids.length) return { value: await fn() };
    const res = await withLeaseLock(db, 'AttendanceLock', `WORKER|${ids[i]}`, () => run(i + 1));
    return res.busy ? res : res.value;
  };
  return run(0);
}

async function archiveRecords(db, batch, caller, now) {
  for (const id of batch.record_ids) {
    const rec = await db.AttendanceRecord.get(id);
    if (rec.status === ARCHIVED) continue;
    await db.AttendanceRecord.update(id, {
      status: ARCHIVED, pre_archive_status: rec.status, archive_batch_id: batch.id, archived_at: now.toISOString(),
      archived_by_internal_user_id: caller.internalUser.id, archived_by_name: caller.actorName, archive_reason: batch.reason,
    });
  }
  return db.AttendanceArchiveBatch.update(batch.id, { state: 'APPLIED', applied_at: now.toISOString() });
}

const presentBatch = (b) => ({
  id: b.id, state: b.state, record_ids: b.record_ids, record_count: b.record_count, active_record_ids: b.active_record_ids || [],
  reason: b.reason, archived_by_name: b.archived_by_name, created_at: b.created_at, applied_at: b.applied_at || null,
  restored_at: b.restored_at || null, restored_by_name: b.restored_by_name || null, restore_reason: b.restore_reason || null,
  summary: b.summary_json ? JSON.parse(b.summary_json) : null,
});

export async function previewArchive(db, { record_ids }) {
  const ids = parseIds(record_ids);
  if (!ids) return bad(400, `יש לשלוח רשימת מזהים תקינה וללא כפילויות (1–${MAX})`);
  return { preview: await buildPreview(db, ids) };
}

export async function applyArchive(db, caller, { record_ids, fingerprint, confirm_active, reason, request_key }, now = new Date()) {
  if (!isRequestId(request_key)) return bad(400, 'מזהה בקשה חסר או לא תקין');
  const prior = (await db.AttendanceArchiveBatch.filter({ request_key }, 'created_date', 1))[0];
  if (prior?.state === 'APPLIED' || prior?.state === 'RESTORED') return { batch: presentBatch(prior), replay: true };
  if (prior) {
    // Interrupted earlier: finish exactly the approved ids of that batch.
    const recs = await db.AttendanceRecord.filter({ id: { $in: prior.record_ids } }, 'id', MAX);
    const res = await withWorkerLocks(db, recs.map((r) => r.worker_profile_id), () => archiveRecords(db, prior, caller, now));
    return res.busy ? res : { batch: presentBatch(res.value), resumed: true };
  }
  const ids = parseIds(record_ids);
  if (!ids) return bad(400, `יש לשלוח רשימת מזהים תקינה וללא כפילויות (1–${MAX})`);
  const why = String(reason || '').trim();
  if (why.length < 3 || why.length > 500) return bad(400, 'יש לציין סיבה לארכוב');
  if (typeof fingerprint !== 'string' || !fingerprint) return bad(400, 'יש להריץ תצוגה מקדימה ולאשר אותה לפני הארכוב');
  const first = await db.AttendanceRecord.filter({ id: { $in: ids } }, 'id', MAX);
  const res = await withWorkerLocks(db, first.map((r) => r.worker_profile_id), async () => {
    const data = await gather(db, ids);
    const preview = await buildPreview(db, ids, data);
    if (!preview.ok) return bad(409, preview.blocking.join(' · '), { preview });
    if (preview.fingerprint !== fingerprint) return bad(409, 'הרשומות השתנו מאז התצוגה המקדימה — יש להריץ אותה שוב ולאשר מחדש', { preview });
    if (preview.active_record_ids.length && confirm_active !== true) return bad(400, 'הרשימה כוללת משמרת פתוחה — נדרש אישור מפורש לארכוב כניסה פעילה', { preview });
    const batch = await db.AttendanceArchiveBatch.create({
      request_key, state: 'PENDING', record_ids: ids, record_count: ids.length, active_record_ids: preview.active_record_ids,
      active_confirmed: preview.active_record_ids.length > 0, fingerprint, reason: why,
      summary_json: JSON.stringify({ totals: preview.totals, linked: preview.linked, employees: preview.employees }),
      snapshot_json: JSON.stringify(data), archived_by_internal_user_id: caller.internalUser.id, archived_by_name: caller.actorName,
      created_at: now.toISOString(),
    });
    return archiveRecords(db, batch, caller, now);
  });
  if (res.busy) return res;
  return res.value?.error ? res.value : { batch: presentBatch(res.value) };
}

// Restore refuses (and changes nothing) if a record would now overlap a newer session or a second open clock-in.
export async function restoreArchive(db, caller, { batch_id, reason, request_key }, now = new Date()) {
  if (!isRequestId(request_key)) return bad(400, 'מזהה בקשה חסר או לא תקין');
  if (!isId(batch_id)) return bad(400, 'מזהה ארכוב לא תקין');
  const batch = await db.AttendanceArchiveBatch.get(batch_id).catch((e) => (e?.status === 404 ? null : Promise.reject(e)));
  if (!batch) return bad(404, 'הארכוב לא נמצא');
  if (batch.state === 'RESTORED') return batch.restore_request_key === request_key ? { batch: presentBatch(batch), replay: true } : bad(409, 'הארכוב כבר שוחזר');
  if (batch.state !== 'APPLIED') return bad(409, 'הארכוב לא הושלם — לא ניתן לשחזר');
  const why = String(reason || '').trim();
  if (why.length < 3 || why.length > 500) return bad(400, 'יש לציין סיבה לשחזור');
  const first = await db.AttendanceRecord.filter({ archive_batch_id: batch.id }, 'id', MAX);
  const res = await withWorkerLocks(db, first.map((r) => r.worker_profile_id), async () => {
    const recs = (await db.AttendanceRecord.filter({ archive_batch_id: batch.id }, 'effective_start_at', MAX)).filter((r) => r.status === ARCHIVED);
    const conflicts = [];
    for (const r of recs) {
      if (r.pre_archive_status === 'VOIDED') continue;
      const near = await db.AttendanceRecord.filter({ worker_profile_id: r.worker_profile_id,
        effective_start_at: { $gte: new Date(Date.parse(r.effective_start_at) - 2 * DAY).toISOString(), $lte: new Date(Date.parse(r.effective_start_at) + 2 * DAY).toISOString() } }, 'effective_start_at', 300);
      const end = r.pre_archive_status === 'ACTIVE' ? r.auto_close_due_at : r.effective_end_at;
      const clash = findOverlap(near, r.effective_start_at, end, r.id);
      if (clash) conflicts.push(`${r.id} חופפת לרשומה ${clash.id}`);
      if (r.pre_archive_status === 'ACTIVE' && (await db.AttendanceRecord.filter({ worker_profile_id: r.worker_profile_id, status: 'ACTIVE' }, 'id', 5)).length) {
        conflicts.push(`${r.id}: לעובד/ת כבר יש משמרת פתוחה`);
      }
    }
    if (conflicts.length) return bad(409, `לא ניתן לשחזר: ${conflicts.join(' · ')}`, { conflicts });
    for (const r of recs) await db.AttendanceRecord.update(r.id, { status: r.pre_archive_status, restored_at: now.toISOString(), restored_by_name: caller.actorName });
    return db.AttendanceArchiveBatch.update(batch.id, { state: 'RESTORED', restored_at: now.toISOString(), restored_by_internal_user_id: caller.internalUser.id,
      restored_by_name: caller.actorName, restore_reason: why, restore_request_key: request_key });
  });
  if (res.busy) return res;
  return res.value?.error ? res.value : { batch: presentBatch(res.value) };
}

export async function listArchives(db) {
  return { batches: (await db.AttendanceArchiveBatch.filter({}, '-created_at', 20)).map(presentBatch) };
}