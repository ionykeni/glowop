import { parts } from './payrollWorkbookCells.js';

const OT = ['overtime125', 'overtime150', 'weekly_rest_ot175', 'weekly_rest_ot200'];
const REST = ['weekly_rest', 'weekly_rest_ot175', 'weekly_rest_ot200'];
const sum = (x, keys) => keys.reduce((n, k) => n + (x[k] || 0), 0);
const known = (x) => !x.legal.unresolved;

export const newestFirst = (a, b) => Date.parse(b.start_at) - Date.parse(a.start_at) || a.id.localeCompare(b.id);
export function exportSessions(worker) {
  const byId = new Map();
  for (const d of worker.days) for (const r of d.rows) {
    if (r.kind !== 'verified' || r.invalid) continue;
    const ind = r.export_indicators;
    if (!byId.has(r.id)) byId.set(r.id, { ...r, date: parts(r.start_at)[0], ms: 0, legal: {}, night: ind?.night ?? null,
      nightUnknown: !!ind?.night_unresolved, yomitUnknown: !!ind?.yomit_unresolved, hourly: true });
    const s = byId.get(r.id);
    s.ms += r.counted_ms;
    s.hourly &&= !r.counted_ms || !!ind?.hourly_basis;
    for (const [k, v] of Object.entries(r.legal || { unresolved: r.counted_ms })) s.legal[k] = (s.legal[k] || 0) + v;
  }
  const sessions = [...byId.values()].sort(newestFirst);
  const days = new Map();
  for (const s of sessions) days.set(s.date, (days.get(s.date) || 0) + s.ms);
  for (const s of sessions) if (days.has(s.date)) { s.daily = days.get(s.date); days.delete(s.date); }
  return sessions;
}

const sumKnown = (values) => values.some((v) => v != null) ? values.reduce((n, v) => n + (v ?? 0), 0) : null;
const paidHours = (s) => s.hourly && known(s) && !s.legal.holiday ? s.ms : null;
export function attendanceValues(sessions, item) {
  const legal = item?.legal || Object.fromEntries([...OT, 'regular', 'weekly_rest', 'holiday', 'unresolved'].map((k) => [k, sessions.reduce((n, s) => n + (s.legal[k] || 0), 0)]));
  const shabbat = (s) => sum(s.legal, REST) > 0 ? 1 : known(s) ? 0 : null;
  const nullable = (key) => legal.unresolved || !sessions.length ? null : (legal[key] || 0);
  const paid = sessions.length && sessions.every((s) => paidHours(s) != null) ? sumKnown(sessions.map(paidHours)) : null;
  return { ms: item?.ms ?? sessions.reduce((n, s) => n + s.ms, 0), daily: item?.daily, date: item?.date,
    start: item?.start_at, end: item?.end_at, employeeNote: item?.employee_note, managerNote: item?.manager_note,
    night: sessions.some((s) => s.nightUnknown) ? null : sumKnown(sessions.map((s) => s.night)),
    shabbat: item ? shabbat(item) : sessions.every((s) => shabbat(s) != null) ? sumKnown(sessions.map(shabbat)) : null,
    paid, base: paid, regular: nullable('regular'), overtime125: nullable('overtime125'), overtime150: nullable('overtime150'),
    weekly_rest: nullable('weekly_rest'), weekly_rest_ot175: nullable('weekly_rest_ot175'), weekly_rest_ot200: nullable('weekly_rest_ot200'),
    holiday: legal.holiday || nullable('holiday'), overtime: !legal.unresolved && !legal.holiday && sessions.length ? sum(legal, OT) : null };
}