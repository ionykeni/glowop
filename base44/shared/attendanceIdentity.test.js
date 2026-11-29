import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAttendanceCaller, canManageAttendance } from './attendanceAuth.js';
import { canRunAttendanceJobs, isPersonalAttendanceOnly } from './attendanceIdentity.js';
import { managerDay, myMonth, recordAudit, attendanceReport } from './attendanceRead.js';
import { managerRequests, submitRequest, approveRequest, rejectRequest } from './attendanceRequests.js';
import { attendanceNotificationInbox } from './attendanceNotificationInbox.js';
import { servePayrollHours } from './payrollHoursRead.js';
import { serveCleaningHours } from './cleaningHoursAccess.js';
import { makeDb } from './attendanceTestDb.js';
import { clockIn, clockOut } from './attendanceSession.js';

const appUser = { id: '6a12c69c2cea4fd6f4d2c155', email: 'vered@keren-hador.com', role: 'admin' };
const internalUser = { id: '6a12c080236677c9b214abc4', email: appUser.email, active: true, role: 'SUPER_ADMIN' };
const worker = { id: 'worker-personal', is_active: true, internal_user_id: internalUser.id };
const req = body => new Request('https://example.test/', { method: 'POST', headers: { Authorization: 'Bearer fixture' }, body: JSON.stringify(body || {}) });
const client = ({ user = appUser, internal = internalUser, profile = null, extra = {} } = {}) => ({ auth: { me: async () => user }, asServiceRole: { entities: {
  InternalUser: { list: async () => [internal] }, WorkerProfile: { filter: async query => profile && profile.internal_user_id === query.internal_user_id ? [profile] : [] }, ...extra,
} } });

test('verified Vered account without a linked WorkerProfile is denied before attendance reads', async () => {
  assert.equal((await resolveAttendanceCaller(client(), req({ worker_id: worker.id, is_manager: true }))).error.status, 403);
  assert.equal(canRunAttendanceJobs(appUser), false);
  assert.equal(isPersonalAttendanceOnly({ ...appUser, email: 'changed@example.test' }), true);
  assert.equal(isPersonalAttendanceOnly({ id: 'different', email: ' VERED@KEREN-HADOR.COM ' }), true);
  assert.equal(isPersonalAttendanceOnly({ id: 'different', email: 'changed@example.test' }, internalUser), true);
});

test('both payroll gateways reject Vered before records are read, even with a forged role in the request', async () => {
  for (const invoke of [servePayrollHours, serveCleaningHours]) {
    for (const action of ['directory', 'list', 'create', 'update']) {
      const result = await invoke(client(), req({ action, role: 'SUPER_ADMIN', month: '2026-11' }));
      assert.equal(result.status, 403);
    }
  }
});

test('a verified linked profile grants only personal attendance and correction submission', async () => {
  const caller = await resolveAttendanceCaller(client({ profile: worker }), req());
  assert.deepEqual(caller.access, { isManager: false, canClock: true, canView: true });
  assert.equal((await managerDay({}, caller)).status, 403);
  assert.equal((await attendanceReport({}, caller)).status, 403);
  assert.equal((await managerRequests({}, caller)).status, 403);
  const db = makeDb();
  const start = '2026-11-08T08:00:00.000Z', end = '2026-11-08T09:00:00.000Z';
  const own = await db.AttendanceRecord.create({ worker_profile_id: worker.id, status: 'CLOSED', effective_start_at: start, effective_end_at: end, local_date: '2026-11-08' });
  const foreign = await db.AttendanceRecord.create({ worker_profile_id: 'worker-other', status: 'CLOSED', effective_start_at: start, effective_end_at: end, local_date: '2026-11-08' });
  const history = await myMonth(db, caller, '2026-11', new Date('2026-11-29T00:00:00Z'));
  assert.ok(JSON.stringify(history).includes(own.id));
  assert.ok(!JSON.stringify(history).includes(foreign.id));
  assert.equal((await recordAudit(db, caller, own.id)).record.id, own.id);
  assert.equal((await recordAudit(db, caller, foreign.id)).status, 404);
  const change = await submitRequest(db, caller, { type: 'VOID', recordId: own.id, requestKey: 'request-1' });
  assert.equal(change.pending, true);
  assert.equal((await approveRequest(db, caller, { id: change.request.id })).status, 403);
  assert.equal((await rejectRequest(db, caller, { id: change.request.id })).status, 403);
  assert.equal((await db.AttendanceRecord.get(own.id)).status, 'CLOSED');
  const clocked = await clockIn(db, caller, { requestId: 'personal-clock', now: new Date('2026-11-29T09:00:00Z') });
  assert.equal(clocked.record.worker_id, worker.id);
  const closed = await clockOut(db, caller, { now: new Date('2026-11-29T10:00:00Z') });
  assert.equal(closed.record.id, clocked.record.id);
  assert.equal(closed.record.worked_minutes, 60);
});

test('restricted inbox queries and bulk actions are scoped to personal reminders only', async () => {
  const queries = [];
  const entity = { aggregate: async ({ query }) => (queries.push(query), { rows: [] }), filter: async (q, opts) => (queries.push(q), typeof opts === 'string' ? [] : { items: [] }), updateMany: async q => (queries.push(q), { updated: 0 }) };
  for (const action of ['summary', 'list', 'read_all', 'archive']) await attendanceNotificationInbox(entity, appUser.id, { action, folder: 'inbox', id: 'ffffffffffffffffffffffff' }, undefined, worker.id);
  assert.equal(queries.length, 4);
  for (const query of queries) {
    assert.equal(query.recipient_user_id, appUser.id);
    assert.equal(query.worker_id, worker.id);
    assert.ok(!query.event_type.$in.includes('NINE_HOURS'));
  }
});

test('other authorized managers retain access; effective record rules deny the verified app identity', async () => {
  const other = { id: 'other-admin', email: 'other@example.test', role: 'admin', collaborator_role: 'editor' };
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const caller = await resolveAttendanceCaller(client({ user: other, internal: { id: 'other-internal', email: other.email, active: true, role } }), req());
    assert.equal(canManageAttendance(caller), true);
  }
  assert.equal(canRunAttendanceJobs(other), true);
  const match = (rule, user) => {
    if (rule === false) return false;
    if (rule.$and) return rule.$and.every(r => match(r, user));
    if (rule.$nor) return !rule.$nor.some(r => match(r, user));
    return Object.entries(rule.user_condition).every(([key, value]) => user[key] === value);
  };
  for (const name of ['AttendanceRecord', 'AttendanceCorrection', 'AttendanceCorrectionRequest', 'AttendanceLock', 'PayrollHoursArrangement', 'AttendanceNotification', 'CleaningWorkShift']) {
    const rls = JSON.parse(readFileSync(new URL(`../entities/${name}.jsonc`, import.meta.url), 'utf8')).rls;
    assert.equal(match(rls.read, { ...appUser, collaborator_role: 'editor' }), false, name);
    if (!['AttendanceNotification', 'CleaningWorkShift'].includes(name)) assert.equal(match(rls.read, other), true, name);
  }
});