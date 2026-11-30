// Pure planning of employment-arrangement changes (no I/O). Every change is fitted into the worker's
// active history so that active periods never overlap: overlapped periods are shortened, split around
// the new period, or superseded (voided, kept for audit). Nothing is ever deleted.
import { addDays } from './workScheduleReport.js';

export const OPEN_END = '9999-12-31';
const endOf = (a) => a.effective_through || OPEN_END;
const shown = (d) => (d === OPEN_END ? null : d);
export const BUSINESS_FIELDS = ['worker_profile_id', 'compensation_type', 'hourly_wage', 'daily_wage', 'daily_work_definition', 'monthly_salary',
  'monthly_hours_divisor', 'global_overtime_amount', 'global_overtime_covered_hours', 'global_overtime_review_status', 'night_shift_allowance', 'workweek_days', 'weekly_rest_day',
  'holiday_calendar', 'legal_framework', 'overtime_review_status', 'review_reference', 'notes', 'shabbat_supplement', 'monthly_proration',
  'daily_regular_hours', 'rest_eve_regular_hours', 'night_regular_hours', 'weekly_regular_hours', 'weekly_rest_start', 'weekly_rest_hours'];
const fail = (error, status = 400, code) => ({ error, status, ...(code ? { code } : {}) });
const businessOf = (a) => Object.fromEntries(BUSINESS_FIELDS.filter((k) => a[k] != null && a[k] !== '').map((k) => [k, a[k]]));
const withRange = (values, from, through) => ({ ...values, effective_from: from, ...(through === OPEN_END ? {} : { effective_through: through }) });

// Fit [from, through] into the other active rows.
function fit(others, from, through) {
  const voids = [], updates = [], creates = [], impacts = [];
  for (const a of others) {
    if (a.effective_from > through || endOf(a) < from) continue;
    const before = a.effective_from < from, after = endOf(a) > through;
    const was = { from: a.effective_from, through: a.effective_through || null };
    if (before) updates.push({ id: a.id, patch: { effective_through: addDays(from, -1) } });
    if (before && after) {
      creates.push(withRange(businessOf(a), addDays(through, 1), endOf(a)));
      impacts.push({ kind: 'SPLIT', id: a.id, compensation_type: a.compensation_type, was, parts: [{ from: a.effective_from, through: addDays(from, -1) }, { from: addDays(through, 1), through: a.effective_through || null }] });
    } else if (before) {
      impacts.push({ kind: 'SHORTENED', id: a.id, compensation_type: a.compensation_type, was, parts: [{ from: a.effective_from, through: addDays(from, -1) }] });
    } else if (after) {
      updates.push({ id: a.id, patch: { effective_from: addDays(through, 1) } });
      impacts.push({ kind: 'SHORTENED', id: a.id, compensation_type: a.compensation_type, was, parts: [{ from: addDays(through, 1), through: a.effective_through || null }] });
    } else {
      voids.push(a.id);
      impacts.push({ kind: 'REPLACED', id: a.id, compensation_type: a.compensation_type, was, parts: [] });
    }
  }
  return { voids, updates, creates, impacts };
}

// Resulting active history; returns overlap (should never happen) and coverage gaps for the manager to see.
function simulate(active, plan) {
  const patch = new Map(plan.updates.map((u) => [u.id, u.patch]));
  const rows = [...active.filter((a) => !plan.voids.includes(a.id)).map((a) => ({ ...a, ...patch.get(a.id) })), ...plan.creates]
    .sort((x, y) => x.effective_from.localeCompare(y.effective_from));
  const gaps = [];
  for (let i = 1; i < rows.length; i++) {
    const prevEnd = endOf(rows[i - 1]);
    if (rows[i].effective_from <= prevEnd) return { overlap: true };
    if (rows[i].effective_from > addDays(prevEnd, 1)) gaps.push({ from: addDays(prevEnd, 1), through: addDays(rows[i].effective_from, -1) });
  }
  return { gaps };
}

// FNV-1a over the plan and the current rows: the preview the manager confirmed must still be what gets applied.
function fingerprint(value) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}

// mode: UPDATE (new conditions from a date, up to the next existing period), CORRECT (replace an existing
// arrangement with corrected values and dates), VOID (cancel an arrangement).
export function planChange({ existing, mode, input, targetId, today }) {
  const active = existing.filter((a) => a.status !== 'VOIDED');
  const target = targetId ? active.find((a) => a.id === targetId) : null;
  if (mode !== 'UPDATE' && !target) return fail('ההסדר לא נמצא או כבר בוטל', 404);
  let plan, from, through, affectedFrom, affectedThrough, impacts;
  if (mode === 'VOID') {
    plan = { voids: [target.id], updates: [], creates: [] };
    impacts = [{ kind: 'CANCELLED', id: target.id, compensation_type: target.compensation_type, was: { from: target.effective_from, through: target.effective_through || null }, parts: [] }];
    // Cancelling the latest period gives its time back to the period it had closed (same as before it was added).
    const isLatest = !active.some((a) => a.effective_from > target.effective_from);
    const previous = isLatest && active.find((a) => a.effective_through === addDays(target.effective_from, -1));
    if (previous) {
      plan.updates.push({ id: previous.id, patch: { effective_through: target.effective_through || null } });
      impacts.push({ kind: 'EXTENDED', id: previous.id, compensation_type: previous.compensation_type, was: { from: previous.effective_from, through: previous.effective_through }, parts: [{ from: previous.effective_from, through: target.effective_through || null }] });
    }
    affectedFrom = target.effective_from; affectedThrough = endOf(target);
  } else {
    from = input.effective_from;
    if (mode === 'UPDATE') {
      const next = active.map((a) => a.effective_from).filter((d) => d > from).sort()[0];
      through = next ? addDays(next, -1) : OPEN_END;
    } else through = input.effective_through || OPEN_END;
    const others = active.filter((a) => a.id !== target?.id);
    const fitted = fit(others, from, through);
    plan = { voids: [...(target ? [target.id] : []), ...fitted.voids], updates: fitted.updates, creates: [withRange(businessOf(input), from, through), ...fitted.creates] };
    impacts = [...(target ? [{ kind: 'CORRECTED', id: target.id, compensation_type: target.compensation_type, was: { from: target.effective_from, through: target.effective_through || null }, parts: [{ from, through: shown(through) }] }] : []), ...fitted.impacts];
    affectedFrom = target && target.effective_from < from ? target.effective_from : from;
    affectedThrough = target && endOf(target) > through ? endOf(target) : through;
  }
  const result = simulate(active, plan);
  if (result.overlap) return fail('השינוי היה יוצר הסדרים חופפים ולכן לא נשמר', 409);
  const retroactive = affectedFrom < today;
  return { plan, impacts, gaps: result.gaps, retroactive, affected_from: affectedFrom, affected_through: shown(affectedThrough),
    new_period: mode === 'VOID' ? null : { from, through: shown(through) },
    fingerprint: fingerprint({ mode, plan, rows: active.map((a) => [a.id, a.updated_date || a.created_at || '']) }) };
}