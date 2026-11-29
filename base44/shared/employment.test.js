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
    WorkerProfile: entity([{ id: WORKER_ID, full_name: 'עובד בדיקה' }]), EmploymentArrangement: entity(employment), AttendanceLock: entity() };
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
    for (const body of [{ action: 'summary' }, { action: 'history', worker_id: WORKER_ID }, { action: 'create', request_key: key(), arrangement: base }, { action: 'payroll', month: '2026-11' }]) {
      const db = client(user, { employment: [{ id: 'x', worker_profile_id: WORKER_ID, status: 'ACTIVE', effective_from: '2026-01-01', monthly_salary: 1 }] });
      assert.equal((await call(db, body)).status, 403);
      assert.ok(!db.reads.includes('EmploymentArrangement'));
    }
    assert.deepEqual((await call(client(user), { action: 'access' })).body, { allowed: false });
  }
  assert.deepEqual((await call(client(IONATHAN), { action: 'access' })).body, { allowed: true });
});

test('salary changes append history, close the previous period and never overwrite amounts', async () => {
  const db = client(SHAHAF);
  const first = await call(db, { action: 'create', request_key: key(), arrangement: { ...base, effective_from: '2026-11-01' } });
  assert.equal(first.status, 200);
  const k = key();
  const second = await call(db, { action: 'create', request_key: k, arrangement: { ...base, monthly_salary: 13000, effective_from: '2026-12-01' } });
  assert.equal(second.status, 200);
  assert.equal((await call(db, { action: 'create', request_key: k, arrangement: { ...base, effective_from: '2026-12-01' } })).body.arrangement.id, second.body.arrangement.id, 'idempotent');
  const rows = db.entities.EmploymentArrangement.rows;
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].monthly_salary, rows[0].effective_through, rows[0].period_closed_by_email], [12000, '2026-11-30', SHAHAF.email]);
  assert.equal(rows[1].created_by_email, SHAHAF.email);
  assert.equal((await call(db, { action: 'create', request_key: key(), arrangement: { ...base, effective_from: '2026-11-15' } })).status, 409, 'no overlap/insert before latest');
  const history = await call(db, { action: 'history', worker_id: WORKER_ID });
  assert.deepEqual(history.body.arrangements.map((a) => a.monthly_salary), [13000, 12000]);
});

test('retroactive starts need explicit confirmation; only a future latest arrangement can be voided', async () => {
  const db = client(IONATHAN);
  const retro = await call(db, { action: 'create', request_key: key(), arrangement: { ...base, effective_from: '2026-09-01' } });
  assert.deepEqual([retro.status, retro.body.code], [409, 'RETROACTIVE_CONFIRMATION_REQUIRED']);
  const current = await call(db, { action: 'create', request_key: key(), confirm_retroactive: true, arrangement: { ...base, effective_from: '2026-09-01' } });
  const future = await call(db, { action: 'create', request_key: key(), arrangement: { ...base, effective_from: '2027-01-01' } });
  assert.equal((await call(db, { action: 'void', worker_id: WORKER_ID, arrangement_id: current.body.arrangement.id })).status, 409);
  assert.equal((await call(db, { action: 'void', worker_id: WORKER_ID, arrangement_id: future.body.arrangement.id })).status, 200);
  const [prev, voided] = db.entities.EmploymentArrangement.rows;
  assert.equal(prev.effective_through, null, 'previous open-ended period restored');
  assert.equal(voided.status, 'VOIDED');
  assert.equal(voided.monthly_salary, 12000, 'voided rows are kept for audit');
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