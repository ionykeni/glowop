// Confidential employment-conditions endpoint. Only the account-specific allowlist may read or write;
// every other caller (other admins included) gets 403 before any EmploymentArrangement read.
import { resolveCaller } from './workforceAuth.js';
import { canManageEmployment } from './employmentAccess.js';
import { localDateOf } from './workScheduleReport.js';
import { isWorkerId, summarizeCurrent } from './employmentPolicy.js';
import { readAll, previewChange, applyChange, changeLog, correctionsForMonth } from './employmentChange.js';
import { loadPayrollData, PayrollScopeError } from './payrollHoursRead.js';
import { preparePay, teamSubtotals } from './payrollPay.js';
import { konanException } from './konanExceptions.js';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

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
      return json({ report: data.report, pay, teams: teamSubtotals(pay), corrections: await correctionsForMonth(db, data.range, body.worker_id) });
    } catch (error) {
      if (error instanceof PayrollScopeError) return json({ error: error.message }, 422);
      throw error;
    }
  }

  // Published Konan duty marked "not performed" (or restored), with reason and audit trail.
  if (body?.action === 'konan_exception') {
    const out = await konanException(db, body, actor, now);
    return out.error ? json({ error: out.error }, out.status) : json(out);
  }

  if (body?.action === 'history') {
    if (!isWorkerId(body.worker_id)) return json({ error: 'עובד לא תקין' }, 400);
    if (!await workerExists(db, body.worker_id)) return json({ error: 'העובד לא נמצא' }, 404);
    const rows = await readAll(db.EmploymentArrangement, { worker_profile_id: body.worker_id });
    rows.sort((a, b) => b.effective_from.localeCompare(a.effective_from) || String(b.created_at).localeCompare(String(a.created_at)));
    return json({ today, arrangements: rows, changes: await changeLog(db, body.worker_id) });
  }

  // Two-step change: preview shows exactly which periods are shortened, split or replaced; apply re-plans under the
  // worker lock and only proceeds if the plan is unchanged.
  if (body?.action === 'preview' || body?.action === 'apply') {
    if (!isWorkerId(body.worker_id)) return json({ error: 'עובד לא תקין' }, 400);
    if (!await workerExists(db, body.worker_id)) return json({ error: 'העובד לא נמצא' }, 404);
    const out = body.action === 'preview' ? await previewChange(db, body, today) : await applyChange(db, body, actor, today, now);
    if (out.error) return json({ error: out.error, code: out.code }, out.status);
    return json(out);
  }

  return json({ error: 'Unsupported action' }, 400);
}