// Confidential employment-conditions endpoint. Only the account-specific allowlist may read or write;
// every other caller (other admins included) gets 403 before any EmploymentArrangement read.
import { resolveCaller } from './workforceAuth.js';
import { canManageEmployment } from './employmentAccess.js';
import { localDateOf } from './workScheduleReport.js';
import { withLeaseLock } from './leaseLock.js';
import { isWorkerId, validateArrangement, planNewArrangement, planVoid, summarizeCurrent } from './employmentPolicy.js';
import { loadPayrollData, PayrollScopeError } from './payrollHoursRead.js';
import { preparePay, teamSubtotals } from './payrollPay.js';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readAll(entity, query) {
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

async function workerExists(db, id) {
  const page = await db.WorkerProfile.filter({ id }, { limit: 1 });
  return page.items[0] || null;
}

export async function serveEmployment(base44, req, now = new Date()) {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!req.headers.get('Authorization')) return json({ error: 'נדרשת התחברות' }, 401);
  const caller = await resolveCaller(base44);
  if (caller.error) return caller.error;
  const allowed = canManageEmployment(caller);
  const body = await req.json().catch(() => null);
  if (body?.action === 'access') return json({ allowed });
  if (!allowed) return json({ error: 'ניהול עובדים ותנאי שכר זמין למורשים בלבד' }, 403);
  const db = base44.asServiceRole.entities;
  const today = localDateOf(now.getTime());
  const actor = { email: caller.email, id: caller.internalUser.id, name: caller.internalUser.name || caller.email };

  if (body?.action === 'summary') {
    return json({ summaries: summarizeCurrent(await readAll(db.EmploymentArrangement, { status: 'ACTIVE' }), today) });
  }

  // Confidential pay preparation: the same verified-hours report, priced with the stored effective-dated conditions.
  if (body?.action === 'payroll') {
    try {
      const data = await loadPayrollData(db, body, now);
      if (data.error) return json({ error: data.error }, data.status);
      const teamOf = new Map(data.profiles.map((p) => [p.id, p.default_team || 'OTHER']));
      const pay = data.report.workers.map((w) => preparePay(w, data.employmentRows, data.range, teamOf.get(w.id) || 'OTHER', now));
      return json({ report: data.report, pay, teams: teamSubtotals(pay) });
    } catch (error) {
      if (error instanceof PayrollScopeError) return json({ error: error.message }, 422);
      throw error;
    }
  }

  if (body?.action === 'history') {
    if (!isWorkerId(body.worker_id)) return json({ error: 'עובד לא תקין' }, 400);
    if (!await workerExists(db, body.worker_id)) return json({ error: 'העובד לא נמצא' }, 404);
    const rows = await readAll(db.EmploymentArrangement, { worker_profile_id: body.worker_id });
    rows.sort((a, b) => b.effective_from.localeCompare(a.effective_from) || String(b.created_at).localeCompare(String(a.created_at)));
    return json({ today, arrangements: rows });
  }

  if (body?.action === 'create') {
    const checked = validateArrangement(body.arrangement);
    if (checked.error) return json({ error: checked.error }, checked.status);
    const input = checked.value;
    if (!UUID.test(String(body.request_key || ''))) return json({ error: 'בקשה לא תקינה' }, 400);
    if (!await workerExists(db, input.worker_profile_id)) return json({ error: 'העובד לא נמצא' }, 404);
    const run = await withLeaseLock(db, 'AttendanceLock', `EMPLOYMENT|${input.worker_profile_id}`, async () => {
      const existing = await readAll(db.EmploymentArrangement, { worker_profile_id: input.worker_profile_id });
      const repeat = existing.find((a) => a.request_key === body.request_key);
      if (repeat) return { arrangement: repeat };
      const plan = planNewArrangement({ existing, input, today, confirmRetroactive: body.confirm_retroactive });
      if (plan.error) return plan;
      const at = now.toISOString();
      if (plan.close) await db.EmploymentArrangement.update(plan.close.id, { effective_through: plan.close.effective_through, period_closed_at: at, period_closed_by_email: actor.email });
      const arrangement = await db.EmploymentArrangement.create({ ...input, status: 'ACTIVE', request_key: body.request_key,
        replaced_arrangement_id: plan.close?.id || '', replaced_previous_through: plan.close?.previous_through || '',
        created_by_internal_user_id: actor.id, created_by_email: actor.email, created_by_name: actor.name, created_at: at });
      return { arrangement };
    });
    if (run.busy) return json({ error: 'שמירה אחרת מתבצעת עבור העובד. נסו שוב.' }, 409);
    if (run.value.error) return json({ error: run.value.error, code: run.value.code }, run.value.status);
    return json({ arrangement: run.value.arrangement });
  }

  if (body?.action === 'void') {
    if (!isWorkerId(body.worker_id) || typeof body.arrangement_id !== 'string') return json({ error: 'בקשה לא תקינה' }, 400);
    const run = await withLeaseLock(db, 'AttendanceLock', `EMPLOYMENT|${body.worker_id}`, async () => {
      const existing = await readAll(db.EmploymentArrangement, { worker_profile_id: body.worker_id });
      const target = existing.find((a) => a.id === body.arrangement_id);
      const plan = planVoid({ existing, target, today });
      if (plan.error) return plan;
      const at = now.toISOString();
      await db.EmploymentArrangement.update(target.id, { status: 'VOIDED', voided_at: at, voided_by_email: actor.email, void_reason: String(body.reason || '').trim().slice(0, 500) });
      if (plan.restore) await db.EmploymentArrangement.update(plan.restore.id, { effective_through: plan.restore.effective_through, period_closed_at: at, period_closed_by_email: actor.email });
      return { ok: true };
    });
    if (run.busy) return json({ error: 'שמירה אחרת מתבצעת עבור העובד. נסו שוב.' }, 409);
    if (run.value.error) return json({ error: run.value.error }, run.value.status);
    return json({ success: true });
  }

  return json({ error: 'Unsupported action' }, 400);
}