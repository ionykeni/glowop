// Authorized "duty not performed" exceptions for published Konan duties (payroll allowlist only; see employmentServe).
// Never edits the schedule: the exception row is the audit trail (who, when, why) and can be revoked, not deleted.
const KEY = /^[0-9a-f-]{16,64}$/i, ID = /^[0-9a-f]{24}$/i;

async function publishedDuty(db, shiftId) {
  const shift = (await db.WorkShift.filter({ id: shiftId }, { limit: 1 })).items[0];
  if (!shift || shift.row_type !== 'NIGHT_ON_CALL' || shift.status !== 'PLANNED' || !shift.worker_id) return null;
  const schedule = (await db.WorkSchedule.filter({ id: shift.work_schedule_id }, { limit: 1 })).items[0];
  return schedule?.status === 'PUBLISHED' ? shift : null;
}

export async function konanException(db, body, actor, now) {
  const op = body?.op, reason = String(body?.reason || '').trim();
  if (!['exclude', 'restore'].includes(op) || !ID.test(String(body?.shift_id || '')) || !KEY.test(String(body?.request_key || ''))) return { error: 'בקשה לא תקינה', status: 400 };
  if (reason.length < 3 || reason.length > 500) return { error: 'יש לציין סיבה (3–500 תווים)', status: 400 };
  const shift = await publishedDuty(db, body.shift_id);
  if (!shift) return { error: 'כוננות זו אינה בסידור עבודה שפורסם', status: 404 };
  const active = (await db.KonanDutyException.filter({ shift_id: shift.id, state: 'ACTIVE' }, { limit: 5 })).items;
  const at = now.toISOString();
  if (op === 'exclude') {
    if (active.length) return { exception: active[0], replay: true };
    const prior = (await db.KonanDutyException.filter({ request_key: body.request_key }, { limit: 1 })).items[0];
    if (prior) return { exception: prior, replay: true };
    const exception = await db.KonanDutyException.create({ shift_id: shift.id, worker_profile_id: shift.worker_id, date: shift.date, state: 'ACTIVE', reason,
      request_key: body.request_key, created_by_internal_user_id: actor.id, created_by_name: actor.name, created_by_email: actor.email, created_at: at });
    return { exception };
  }
  if (!active.length) return { replay: true };
  for (const e of active) await db.KonanDutyException.update(e.id, { state: 'REVOKED', revoked_at: at, revoked_by_name: actor.name, revoke_reason: reason });
  return { restored: active.length };
}