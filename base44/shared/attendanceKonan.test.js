// SIMULATED data only. כוננות designation: manager-only, audited, idempotent, never changes times.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, callerOf, W1, rid, at } from './attendanceTestDb.js';
import { setKonan } from './attendanceCorrection.js';

const admin = callerOf('ADMIN', null, 'uA');
const emp = callerOf('HOUSEKEEPING_STAFF', W1, 'u1');
const seed = (db, extra = {}) => db.AttendanceRecord.create({ worker_profile_id: W1.id, status: 'CLOSED', effective_start_at: '2026-11-10T19:00:00.000Z',
  effective_end_at: '2026-11-11T05:00:00.000Z', clock_in_at: '2026-11-10T19:00:00.000Z', clock_out_at: '2026-11-11T05:00:00.000Z', ...extra });

test('manager marks and unmarks konan with an audit row each; times untouched; replay applies once', async () => {
  const db = makeDb(), rec = await seed(db), key = rid(), now = at('2026-11-12T08:00:00Z');
  const r1 = await setKonan(db, admin, { recordId: rec.id, konan: true, note: 'כונן לילה', requestId: key, now });
  assert.equal(r1.record.konan_duty, true);
  const again = await setKonan(db, admin, { recordId: rec.id, konan: true, requestId: key, now });
  assert.equal(again.correction_id, r1.correction_id);
  assert.equal(db.AttendanceCorrection.rows.length, 1);
  assert.equal((await setKonan(db, admin, { recordId: rec.id, konan: true, requestId: rid(), now })).status, 409);
  await setKonan(db, admin, { recordId: rec.id, konan: false, requestId: rid(), now });
  const stored = await db.AttendanceRecord.get(rec.id);
  assert.equal(stored.konan_duty, false);
  assert.equal(stored.effective_start_at, rec.effective_start_at);
  assert.equal(stored.effective_end_at, rec.effective_end_at);
  assert.equal(stored.status, 'CLOSED');
  assert.deepEqual(db.AttendanceCorrection.rows.map((c) => [c.change_type, c.state, c.corrected_by_internal_user_id]), [['SET_KONAN', 'APPLIED', 'uA'], ['UNSET_KONAN', 'APPLIED', 'uA']]);
});

test('employees cannot mark konan; active or voided records cannot be marked', async () => {
  const db = makeDb(), rec = await seed(db), now = at('2026-11-12T08:00:00Z');
  assert.equal((await setKonan(db, emp, { recordId: rec.id, konan: true, requestId: rid(), now })).status, 403);
  const voided = await seed(db, { status: 'VOIDED' });
  assert.equal((await setKonan(db, admin, { recordId: voided.id, konan: true, requestId: rid(), now })).status, 409);
  assert.equal(db.AttendanceCorrection.rows.length, 0);
  assert.notEqual((await db.AttendanceRecord.get(rec.id)).konan_duty, true);
});