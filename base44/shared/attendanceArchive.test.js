// SIMULATED records only (in-memory datastore). Run: node --test base44/shared/attendanceArchive.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, callerOf, W1, W2, rid, entity } from './attendanceTestDb.js';
import { previewArchive, applyArchive, restoreArchive, listArchives } from './attendanceArchive.js';
import { findOverlap } from './attendancePolicy.js';

const mgr = callerOf('ADMIN', null, 'iu-mgr');
const H = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
const S = Date.parse('2026-11-24T06:00:00.000Z');

function seed() {
  const db = makeDb();
  db.AttendanceArchiveBatch = entity([], { name: 'batch' });
  const rec = (id, w, start, hours, status = 'CLOSED', extra = {}) => db.AttendanceRecord.rows.push({
    id, worker_profile_id: w.id, worker_name_snapshot: w.full_name, status, source: 'CLOCK', local_date: iso(start).slice(0, 10),
    effective_start_at: iso(start), effective_end_at: status === 'ACTIVE' ? null : iso(start + hours * H), auto_close_due_at: iso(start + 13 * H),
    worked_minutes: hours * 60, updated_date: 'u1', ...extra,
  });
  rec('rec-1', W1, S, 8);
  rec('rec-2', W1, S + 24 * H, 9, 'CLOSED', { correction_count: 1 });
  rec('rec-3', W2, S, 2, 'VOIDED');
  rec('rec-4', W2, S + 48 * H, 0, 'ACTIVE');
  rec('keep', W1, S + 30 * 24 * H, 8); // another month: never touched
  db.AttendanceCorrection.rows.push({ id: 'c1', attendance_record_id: 'rec-2', change_type: 'EDIT_TIMES', state: 'APPLIED' });
  db.AttendanceCorrectionRequest.rows.push({ id: 'q1', request_type: 'ADD', status: 'APPROVED', applied_record_id: 'rec-2', worker_profile_id: W1.id });
  return db;
}
const IDS = ['rec-1', 'rec-2', 'rec-3', 'rec-4'];

test('preview is read-only and lists exactly the requested ids with linked history and the active warning', async () => {
  const db = seed();
  const before = JSON.stringify(db.AttendanceRecord.rows);
  const { preview: p } = await previewArchive(db, { record_ids: IDS });
  assert.equal(JSON.stringify(db.AttendanceRecord.rows), before);
  assert.deepEqual([p.count, p.totals.closed, p.totals.voided, p.totals.active], [4, 2, 1, 1]);
  assert.deepEqual([p.linked.corrections, p.linked.requests], [1, 1]);
  assert.deepEqual(p.active_record_ids, ['rec-4']);
  assert.equal(p.warnings.length, 1);
  assert.ok(p.ok);
  assert.equal(p.employees.find((e) => e.worker_profile_id === W1.id).verified_minutes, 17 * 60);
  assert.ok((await previewArchive(db, { record_ids: ['rec-1', 'rec-1'] })).error, 'duplicates rejected');
  assert.ok((await previewArchive(db, { record_ids: [] })).error);
});

test('apply: needs fingerprint, reason and explicit active confirmation; archives only the approved ids', async () => {
  const db = seed();
  const { preview } = await previewArchive(db, { record_ids: IDS });
  const base = { record_ids: IDS, fingerprint: preview.fingerprint, reason: 'איפוס נתוני בדיקה' };
  assert.equal((await applyArchive(db, mgr, { ...base, request_key: rid() })).status, 400, 'active session needs confirmation');
  assert.equal((await applyArchive(db, mgr, { ...base, fingerprint: 'x', confirm_active: true, request_key: rid() })).status, 409);
  assert.equal(db.AttendanceArchiveBatch.rows.length, 0);
  const key = rid();
  const out = await applyArchive(db, mgr, { ...base, confirm_active: true, request_key: key });
  assert.equal(out.batch.state, 'APPLIED');
  const byId = Object.fromEntries(db.AttendanceRecord.rows.map((r) => [r.id, r]));
  for (const id of IDS) assert.equal(byId[id].status, 'ARCHIVED');
  assert.deepEqual(IDS.map((id) => byId[id].pre_archive_status), ['CLOSED', 'CLOSED', 'VOIDED', 'ACTIVE']);
  assert.equal(byId.keep.status, 'CLOSED', 'other records untouched');
  assert.equal(byId['rec-2'].effective_start_at, iso(S + 24 * H), 'timestamps preserved');
  assert.equal(db.AttendanceCorrection.rows[0].state, 'APPLIED', 'history untouched');
  const snap = JSON.parse(db.AttendanceArchiveBatch.rows[0].snapshot_json);
  assert.deepEqual([snap.records.length, snap.corrections.length, snap.requests.length], [4, 1, 1]);
  assert.ok((await applyArchive(db, mgr, { ...base, confirm_active: true, request_key: key })).replay, 'idempotent');
  assert.equal(db.AttendanceArchiveBatch.rows.length, 1);
  assert.equal((await listArchives(db)).batches[0].record_count, 4);
});

test('apply is refused while a linked correction request is still open', async () => {
  const db = seed();
  db.AttendanceCorrectionRequest.rows.push({ id: 'q2', request_type: 'EDIT', status: 'PENDING', attendance_record_id: 'rec-1', worker_profile_id: W1.id });
  const { preview } = await previewArchive(db, { record_ids: IDS });
  assert.equal(preview.ok, false);
  const out = await applyArchive(db, mgr, { record_ids: IDS, fingerprint: preview.fingerprint, confirm_active: true, reason: 'בדיקה', request_key: rid() });
  assert.equal(out.status, 409);
  assert.ok(db.AttendanceRecord.rows.every((r) => r.status !== 'ARCHIVED'));
});

test('archived records never block a new manual session (alerts are covered in attendanceAlerts.test.js)', () => {
  const archived = { id: 'a', worker_profile_id: W1.id, status: 'ARCHIVED', pre_archive_status: 'CLOSED', effective_start_at: iso(S), effective_end_at: iso(S + 3 * H) };
  assert.equal(findOverlap([archived], iso(S + H), iso(S + 2 * H)), null);
  assert.ok(findOverlap([{ ...archived, status: 'CLOSED' }], iso(S + H), iso(S + 2 * H)), 'control');
});

test('restore puts back the previous statuses; it is refused if a newer session now overlaps', async () => {
  const db = seed();
  const { preview } = await previewArchive(db, { record_ids: ['rec-1', 'rec-2'] });
  const { batch } = await applyArchive(db, mgr, { record_ids: ['rec-1', 'rec-2'], fingerprint: preview.fingerprint, reason: 'בדיקה', request_key: rid() });
  db.AttendanceRecord.rows.push({ id: 'new', worker_profile_id: W1.id, status: 'CLOSED', effective_start_at: iso(S + H), effective_end_at: iso(S + 2 * H) });
  const blocked = await restoreArchive(db, mgr, { batch_id: batch.id, reason: 'שחזור', request_key: rid() });
  assert.equal(blocked.status, 409);
  assert.ok(db.AttendanceRecord.rows.filter((r) => ['rec-1', 'rec-2'].includes(r.id)).every((r) => r.status === 'ARCHIVED'));
  db.AttendanceRecord.rows.find((r) => r.id === 'new').status = 'VOIDED';
  const ok = await restoreArchive(db, mgr, { batch_id: batch.id, reason: 'שחזור', request_key: rid() });
  assert.equal(ok.batch.state, 'RESTORED');
  assert.deepEqual(db.AttendanceRecord.rows.filter((r) => ['rec-1', 'rec-2'].includes(r.id)).map((r) => r.status), ['CLOSED', 'CLOSED']);
});