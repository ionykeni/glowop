// Audited application of employment-arrangement changes. The change log row (with its exact plan) is written
// first; every step is idempotent, so an interrupted change is completed by the next call for the same worker.
import { withLeaseLock } from './leaseLock.js';
import { validateArrangement } from './employmentPolicy.js';
import { planChange } from './employmentReconcile.js';

const MODES = ['UPDATE', 'CORRECT', 'VOID'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (error, status = 400, code) => ({ error, status, ...(code ? { code } : {}) });
const strip = ({ plan_json, before_json, after_json, ...rest }) => rest;

export async function readAll(entity, query) {
  const rows = [];
  let cursor;
  do {
    const page = await entity.filter(query, { sort: 'id', limit: 200, ...(cursor ? { cursor } : {}) });
    rows.push(...page.items);
    if (rows.length > 5000) throw new Error('Too many employment rows');
    cursor = page.has_more ? page.next_cursor : null;
  } while (cursor);
  return rows;
}

// Validates the request shape and plans it against the current history (used by preview and apply).
export function planRequest(body, existing, today) {
  const mode = body?.mode;
  if (!MODES.includes(mode)) return fail('פעולה לא תקינה');
  let input = null;
  if (mode !== 'VOID') {
    const checked = validateArrangement({ ...body.arrangement, worker_profile_id: body.worker_id });
    if (checked.error) return checked;
    input = checked.value;
  }
  if (mode !== 'UPDATE' && typeof body.arrangement_id !== 'string') return fail('יש לבחור הסדר');
  return planChange({ existing, mode, input, targetId: body.arrangement_id, today });
}

async function applyPlan(db, change) {
  const A = db.EmploymentArrangement, plan = JSON.parse(change.plan_json), at = change.changed_at, by = change.editor_email;
  for (const id of plan.voids) await A.update(id, { status: 'VOIDED', voided_at: at, voided_by_email: by, void_reason: change.reason || (change.mode === 'VOID' ? 'בוטל' : 'הוחלף בהסדר מתוקן') });
  for (const u of plan.updates) await A.update(u.id, { ...u.patch, period_closed_at: at, period_closed_by_email: by });
  const existing = await readAll(A, { worker_profile_id: change.worker_profile_id });
  const created = [];
  for (const [i, row] of plan.creates.entries()) {
    const request_key = `${change.request_key}|${i}`;
    created.push(existing.find((a) => a.request_key === request_key) || await A.create({ ...row, status: 'ACTIVE', request_key,
      created_by_internal_user_id: change.editor_internal_user_id, created_by_email: by, created_by_name: change.editor_name, created_at: at }));
  }
  const touched = new Set([...plan.voids, ...plan.updates.map((u) => u.id)]);
  const after = [...(await readAll(A, { worker_profile_id: change.worker_profile_id })).filter((a) => touched.has(a.id)), ...created];
  const primary = change.mode === 'VOID' ? '' : created[0]?.id || '';
  return db.EmploymentArrangementChange.update(change.id, { state: 'APPLIED', applied_at: new Date().toISOString(), after_json: JSON.stringify(after), created_arrangement_id: primary });
}

export async function previewChange(db, body, today) {
  const existing = await readAll(db.EmploymentArrangement, { worker_profile_id: body.worker_id });
  const plan = planRequest(body, existing, today);
  if (plan.error) return plan;
  const { plan: _writes, ...view } = plan;
  return { preview: view };
}

export async function applyChange(db, body, actor, today, now) {
  if (!UUID.test(String(body.request_key || ''))) return fail('בקשה לא תקינה');
  const reason = String(body.reason || '').trim().slice(0, 1000);
  const run = await withLeaseLock(db, 'AttendanceLock', `EMPLOYMENT|${body.worker_id}`, async () => {
    const C = db.EmploymentArrangementChange;
    const log = await readAll(C, { worker_profile_id: body.worker_id });
    const repeat = log.find((c) => c.request_key === body.request_key);
    for (const pending of log.filter((c) => c.state === 'PENDING')) await applyPlan(db, pending);
    if (repeat) return { change: strip(repeat) };
    const existing = await readAll(db.EmploymentArrangement, { worker_profile_id: body.worker_id });
    const plan = planRequest(body, existing, today);
    if (plan.error) return plan;
    if (plan.fingerprint !== body.fingerprint) return fail('הנתונים השתנו מאז הבדיקה. יש לבדוק שוב את השינוי.', 409, 'PLAN_CHANGED');
    if (plan.retroactive && body.confirm_retroactive !== true) return fail('השינוי משפיע על תאריכים שעברו. יש לאשר במפורש שינוי רטרואקטיבי.', 409, 'RETROACTIVE_CONFIRMATION_REQUIRED');
    if ((plan.retroactive || body.mode === 'CORRECT') && !reason) return fail('יש לציין סיבה לתיקון או לשינוי רטרואקטיבי', 400, 'REASON_REQUIRED');
    const touched = new Set([...plan.plan.voids, ...plan.plan.updates.map((u) => u.id)]);
    const change = await C.create({ worker_profile_id: body.worker_id, mode: body.mode, state: 'PENDING', request_key: body.request_key,
      target_arrangement_id: body.arrangement_id || '', effective_from: plan.new_period?.from || '', effective_through: plan.new_period?.through || '',
      affected_from: plan.affected_from, affected_through: plan.affected_through || '', retroactive: plan.retroactive, reason,
      plan_json: JSON.stringify(plan.plan), before_json: JSON.stringify(existing.filter((a) => touched.has(a.id))),
      editor_internal_user_id: actor.id, editor_email: actor.email, editor_name: actor.name, changed_at: now.toISOString() });
    return { change: strip(await applyPlan(db, change)) };
  });
  if (run.busy) return fail('שמירה אחרת מתבצעת עבור העובד. נסו שוב.', 409);
  return run.value;
}

// Audit entries for the history view (snapshots parsed; the internal write plan is not returned).
export async function changeLog(db, workerId) {
  const rows = (await readAll(db.EmploymentArrangementChange, { worker_profile_id: workerId, state: 'APPLIED' }))
    .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)));
  return rows.map(({ plan_json, before_json, after_json, ...c }) => ({ ...c, before: JSON.parse(before_json || '[]'), after: JSON.parse(after_json || '[]') }));
}

// Applied changes touching a payroll month (no amounts), so a recalculated preview is distinguishable from earlier exports.
export async function correctionsForMonth(db, range, workerId) {
  const rows = await readAll(db.EmploymentArrangementChange, { state: 'APPLIED', ...(workerId ? { worker_profile_id: workerId } : {}) });
  return rows.filter((c) => c.affected_from <= range.through && (!c.affected_through || c.affected_through >= range.from))
    .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)))
    .map((c) => ({ id: c.id, worker_profile_id: c.worker_profile_id, mode: c.mode, retroactive: !!c.retroactive, reason: c.reason || '',
      affected_from: c.affected_from, affected_through: c.affected_through || null, editor_name: c.editor_name || c.editor_email, changed_at: c.changed_at }));
}