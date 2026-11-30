import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serveEmployment } from './employmentServe.js';
import { canManageEmployment } from './employmentAccess.js';
import { validateArrangement, employmentForMonth } from './employmentPolicy.js';
import { payrollRange } from './payrollHoursCalendar.js';

// SIMULATED identities mirroring the real account shapes; no production records are touched.
const IONATHAN = { id: '6a12ad33ef6cf92434c45508', email: 'hospitality@glow-glamping.com', role: 'SUPER_ADMIN', active: true, name: 'Ionathan' };
const SHAHAF = { id: '6a12c0370fb2fd692767178d', email: 'shahaf@glow-glamping.com', role: 'SUPER_ADMIN', active: true, name: 'Shahaf' };
const VERED = { id: '6a12c080236677c9b214abc4', email: 'vered@keren-hador.com', role: 'SUPER_ADMIN', active: true, name: 'Vered' };
const OTHER_ADMIN = { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', email: 'other.admin@example.test', role: 'ADMIN', active: true };
const WORKER_USER = { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', email: 'worker@example.test', role: 'HOUSEKEEPING_STAFF', active: true };
const WORKER_ID = '1234567890abcdef12345678';

function entity(rows = []) {
  let seq = 0;
  const match = (r, q) => Object.entries(q).every(([k, v]) => (r[k] ?? null) === v);
  return { rows,
    filter: async (q, opt) => { const hit = rows.filter((r) => match(r, q)).map((r) => ({ ...r })); return opt && typeof opt === 'object' ? { items: hit, has_more: false } : hit; },
    get: async (id) => ({ ...rows.find((r) => r.id === id) }),
    create: async (d) => { const r = { id: `row${++seq}`, ...d }; rows.push(r); return { ...r }; },
    update: async (id, d) => { const r = rows.find((x) => x.id === id); Object.assign(r, d); return { ...r }; },
    updateMany: async (q, { $set }) => { const hit = rows.filter((r) => match(r, q)); hit.forEach((r) => Object.assign(r, $set)); return { updated: hit.length }; },
  };
}
function client(user, { appUserId = 'app-user', employment = [] } = {}) {
  const reads = [];
  const entities = { InternalUser: { list: async () => [IONATHAN, SHAHAF, VERED, OTHER_ADMIN, WORKER_USER] },
    WorkerProfile: entity([{ id: WORKER_ID, full_name: 'עובד בדיקה' }]), EmploymentArrangement: entity(employment), EmploymentArrangementChange: entity(), AttendanceLock: entity() };
  const proxy = new Proxy(entities, { get(t, k) { reads.push(k); return t[k]; } });
  return { reads, entities, auth: { me: async () => ({ id: appUserId, email: user.email, role: 'admin' }) }, asServiceRole: { entities: proxy } };
}
const req = (body) => new Request('https://app.example.test/', { method: 'POST', headers: { Authorization: 'Bearer test' }, body: JSON.stringify(body) });
const call = async (db, body, now = new Date('2026-11-29T10:00:00Z')) => { const r = await serveEmployment(db, req(body), now); return { status: r.status, body: await r.json() }; };
const base = { worker_profile_id: WORKER_ID, compensation_type: 'MONTHLY', monthly_salary: 12000, workweek_days: 5, weekly_rest_day: 'SATURDAY',
  holiday_calendar: 'ISRAEL_JEWISH', legal_framework: 'IL_HOURS_OF_WORK_AND_REST_LAW', overtime_review_status: 'STATUTORY_RULES_APPLY' };
const key = () => crypto.randomUUID();

test('only the two approved accounts pass; Vered, other admins and workers are denied', () => {
  const caller = (u, extra = {}) => ({ internalUser: u, role: u.role, email: u.email, authUser: { email: u.email }, ...extra });
  assert.equal(canManageEmployment(caller(IONATHAN)), true);
  assert.equal(canManageEmployment(caller(SHAHAF)), true);
  assert.equal(canManageEmployment(caller(VERED)), false);
  assert.equal(canManageEmployment(caller(OTHER_ADMIN)), false);
  assert.equal(canManageEmployment(caller(WORKER_USER)), false);
  assert.equal(canManageEmployment(caller({ ...IONATHAN, role: 'OPERATIONS' })), false, 'approved account still needs an admin role');
  assert.equal(canManageEmployment(caller({ ...OTHER_ADMIN, email: IONATHAN.email })), false, 'email alone is not enough');
  assert.equal(canManageEmployment(caller(SHAHAF, { authUser: { id: '6a12c69c2cea4fd6f4d2c155', email: SHAHAF.email } })), false);
});

test('unauthorized callers get 403 before any salary record is read', async () => {
  for (const user of [VERED, OTHER_ADMIN, WORKER_USER]) {
    for (const body of [{ action: 'summary' }, { action: 'history', worker_id: WORKER_ID }, { action: 'preview', worker_id: WORKER_ID, mode: 'UPDATE', arrangement: base },
      { action: 'apply', worker_id: WORKER_ID, mode: 'CORRECT', arrangement_id: 'x', request_key: key(), arrangement: base }, { action: 'payroll', month: '2026-11' }]) {
      const db = client(user, { employment: [{ id: 'x', worker_profile_id: WORKER_ID, status: 'ACTIVE', effective_from: '2026-01-01', monthly_salary: 1 }] });
      assert.equal((await call(db, body)).status, 403);
      assert.ok(!db.reads.includes('EmploymentArrangement'));
    }
    assert.deepEqual((await call(client(user), { action: 'access' })).body, { allowed: false });
  }
  assert.deepEqual((await call(client(IONATHAN), { action: 'access' })).body, { allowed: true });
});

// Preview then apply (the UI flow). Today in these tests is 2026-11-29 (Israel).
const change = async (db, body, extra = {}) => {
  const p = await call(db, { action: 'preview', worker_id: WORKER_ID, ...body });
  if (p.status !== 200) return p;
  return call(db, { action: 'apply', worker_id: WORKER_ID, request_key: key(), fingerprint: p.body.preview.fingerprint, ...body, ...extra });
};
const active = (db) => db.entities.EmploymentArrangement.rows.filter((a) => a.status === 'ACTIVE').sort((a, b) => a.effective_from.localeCompare(b.effective_from));
const ranges = (db) => active(db).map((a) => [a.effective_from, a.effective_through || null, a.monthly_salary]);
const noOverlap = (db) => active(db).forEach((a, i, all) => i && assert.ok(a.effective_from > (all[i - 1].effective_through || '9999'), 'no overlapping active arrangements'));

test('update today and schedule a future change: previous period is closed, amounts never overwritten', async () => {
  const db = client(SHAHAF);
  assert.equal((await change(db, { mode: 'UPDATE', arrangement: { ...base, effective_from: '2026-11-29' } })).status, 200);
  assert.equal((await change(db, { mode: 'UPDATE', arrangement: { ...base, monthly_salary: 13000, effective_from: '2027-01-01' } })).status, 200);
  assert.deepEqual(ranges(db), [['2026-11-29', '2026-12-31', 12000], ['2027-01-01', null, 13000]]);
  assert.equal(active(db)[0].period_closed_by_email, SHAHAF.email);
  const history = await call(db, { action: 'history', worker_id: WORKER_ID });
  assert.deepEqual(history.body.arrangements.map((a) => a.monthly_salary), [13000, 12000]);
  assert.equal(history.body.changes.length, 2);
  assert.ok(!('plan_json' in history.body.changes[0]));
});

test('correct an arrangement back to November 1 although a later arrangement exists; earlier periods preserved', async () => {
  const db = client(IONATHAN, { employment: [
    { id: 'oct', worker_profile_id: WORKER_ID, status: 'ACTIVE', ...base, monthly_salary: 11000, effective_from: '2026-10-01', effective_through: '2026-11-28' },
    { id: 'nov29', worker_profile_id: WORKER_ID, status: 'ACTIVE', ...base, monthly_salary: 12000, effective_from: '2026-11-29' }] });
  const body = { mode: 'CORRECT', arrangement_id: 'nov29', arrangement: { ...base, monthly_salary: 12500, effective_from: '2026-11-01' } };
  const preview = await call(db, { action: 'preview', worker_id: WORKER_ID, ...body });
  assert.equal(preview.body.preview.retroactive, true);
  assert.deepEqual(preview.body.preview.impacts.map((i) => i.kind), ['CORRECTED', 'SHORTENED']);
  const noConfirm = await change(db, body, { reason: 'טעות בתאריך' });
  assert.deepEqual([noConfirm.status, noConfirm.body.code], [409, 'RETROACTIVE_CONFIRMATION_REQUIRED']);
  const noReason = await change(db, body, { confirm_retroactive: true });
  assert.deepEqual([noReason.status, noReason.body.code], [400, 'REASON_REQUIRED']);
  assert.equal(db.entities.EmploymentArrangementChange.rows.length, 0, 'nothing written before confirmation');
  const ok = await change(db, body, { confirm_retroactive: true, reason: 'טעות בתאריך' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ranges(db), [['2026-10-01', '2026-10-31', 11000], ['2026-11-01', null, 12500]]);
  noOverlap(db);
  const replaced = db.entities.EmploymentArrangement.rows.find((a) => a.id === 'nov29');
  assert.deepEqual([replaced.status, replaced.monthly_salary, replaced.void_reason], ['VOIDED', 12000, 'טעות בתאריך'], 'previous values kept');
  const [log] = (await call(db, { action: 'history', worker_id: WORKER_ID })).body.changes;
  assert.deepEqual([log.mode, log.editor_email, log.reason, log.retroactive, log.affected_from, log.effective_from], ['CORRECT', IONATHAN.email, 'טעות בתאריך', true, '2026-11-01', '2026-11-01']);
  assert.ok(log.changed_at && log.applied_at);
  assert.deepEqual(log.before.map((a) => [a.id, a.monthly_salary, a.effective_from, a.effective_through || null]).sort(), [['nov29', 12000, '2026-11-29', null], ['oct', 11000, '2026-10-01', '2026-11-28']]);
  assert.ok(log.after.some((a) => a.status === 'ACTIVE' && a.monthly_salary === 12500));
});

test('update stops before the next period; moving a period inside another splits it; stale previews and replays are safe', async () => {
  const db = client(SHAHAF, { employment: [
    { id: 'a', worker_profile_id: WORKER_ID, status: 'ACTIVE', ...base, effective_from: '2026-09-01', effective_through: '2026-12-31' },
    { id: 'b', worker_profile_id: WORKER_ID, status: 'ACTIVE', ...base, monthly_salary: 14000, effective_from: '2027-01-01' }] });
  const body = { mode: 'CORRECT', arrangement_id: 'b', arrangement: { ...base, monthly_salary: 12800, effective_from: '2026-10-01', effective_through: '2026-10-31' } };
  const p = await call(db, { action: 'preview', worker_id: WORKER_ID, ...body });
  assert.equal((await call(db, { action: 'apply', worker_id: WORKER_ID, request_key: key(), fingerprint: 'stale', confirm_retroactive: true, reason: 'x', ...body })).body.code, 'PLAN_CHANGED');
  // Update-from-a-date stops before the next existing period and splits the period it lands in.
  const db2 = client(SHAHAF, { employment: db.entities.EmploymentArrangement.rows.map((r) => ({ ...r })) });
  const upd = { mode: 'UPDATE', arrangement: { ...base, monthly_salary: 12600, effective_from: '2026-11-01' } };
  const k = key(), pv = await call(db2, { action: 'preview', worker_id: WORKER_ID, ...upd });
  assert.deepEqual(pv.body.preview.new_period, { from: '2026-11-01', through: '2026-12-31' });
  const applyBody = { action: 'apply', worker_id: WORKER_ID, request_key: k, fingerprint: pv.body.preview.fingerprint, confirm_retroactive: true, reason: 'תיקון', ...upd };
  assert.equal((await call(db2, applyBody)).status, 200);
  assert.equal((await call(db2, applyBody)).status, 200, 'replay returns the same change');
  assert.equal(db2.entities.EmploymentArrangementChange.rows.length, 1);
  assert.deepEqual(ranges(db2), [['2026-09-01', '2026-10-31', 12000], ['2026-11-01', '2026-12-31', 12600], ['2027-01-01', null, 14000]]);
  noOverlap(db2);
  // Moving an arrangement into the middle of another period splits that period around it (before / corrected / after).
  assert.deepEqual(p.body.preview.impacts.map((i) => i.kind), ['CORRECTED', 'SPLIT']);
  assert.equal((await call(db, { action: 'apply', worker_id: WORKER_ID, request_key: key(), fingerprint: p.body.preview.fingerprint, confirm_retroactive: true, reason: 'x', ...body })).status, 200);
  assert.deepEqual(ranges(db), [['2026-09-01', '2026-09-30', 12000], ['2026-10-01', '2026-10-31', 12800], ['2026-11-01', '2026-12-31', 12000]]);
  noOverlap(db);
});

test('interrupted change is completed by the next call; future cancellation restores the previous period', async () => {
  const db = client(IONATHAN);
  await change(db, { mode: 'UPDATE', arrangement: { ...base, effective_from: '2026-11-29' } });
  const C = db.entities.EmploymentArrangementChange;
  const update = C.update;
  C.update = async () => { throw new Error('crash'); };
  await assert.rejects(change(db, { mode: 'UPDATE', arrangement: { ...base, monthly_salary: 13000, effective_from: '2027-01-01' } }));
  C.update = update;
  assert.equal(C.rows.at(-1).state, 'PENDING');
  const future = active(db).find((a) => a.effective_from === '2027-01-01');
  assert.equal((await change(db, { mode: 'VOID', arrangement_id: future.id })).status, 200);
  assert.ok(C.rows.every((c) => c.state === 'APPLIED'));
  assert.deepEqual(ranges(db), [['2026-11-29', null, 12000]]);
  const cur = active(db)[0];
  const retro = await change(db, { mode: 'VOID', arrangement_id: cur.id });
  assert.equal(retro.status, 200, 'started arrangement can be cancelled only with confirmation; here it starts today');
});

test('validation keeps only fields of the chosen type; global overtime never implies an exemption', () => {
  const v = validateArrangement({ ...base, effective_from: '2026-12-01', compensation_type: 'HOURLY', hourly_wage: 45.5, monthly_salary: 9999 });
  assert.equal(v.value.hourly_wage, 45.5);
  assert.equal('monthly_salary' in v.value, false);
  assert.equal(validateArrangement({ ...base, effective_from: '2026-12-01', compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT', global_overtime_amount: 1500 })
    .value.global_overtime_review_status, 'REQUIRES_REVIEW', 'an unreviewed global component is stored as requiring review, never as reviewed');
  const global = validateArrangement({ ...base, effective_from: '2026-12-01', compensation_type: 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT',
    global_overtime_amount: 1500, global_overtime_review_status: 'REQUIRES_REVIEW' });
  assert.equal(global.value.overtime_review_status, 'STATUTORY_RULES_APPLY');
  assert.ok(validateArrangement({ ...base, effective_from: '2026-12-01', monthly_salary: 10.001 }).error);
  assert.ok(validateArrangement({ ...base, effective_from: '2026-12-01', overtime_review_status: 'DOCUMENTED_ARRANGEMENT_REVIEWED' }).error, 'needs a reference');
});

test('payroll month view exposes compensation type and coverage only', () => {
  const rows = [{ ...base, worker_profile_id: 'w', status: 'ACTIVE', effective_from: '2026-11-10' }];
  assert.deepEqual(employmentForMonth(rows, payrollRange('2026-11')).get('w'), { compensation_types: ['MONTHLY'], status: 'PARTIAL' });
  assert.deepEqual(employmentForMonth(rows, payrollRange('2026-12')).get('w'), { compensation_types: ['MONTHLY'], status: 'COMPLETE' });
});

test('creating a worker never creates an app login account', () => {
  const src = readFileSync(new URL('../functions/manageWorkerProfiles/entry.ts', import.meta.url), 'utf8');
  assert.ok(!/InternalUser\.(create|bulkCreate)|inviteUser/.test(src));
});