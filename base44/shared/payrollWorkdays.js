// Workday anchoring for payroll indicators (pure, Israel-local).
// • A session that starts within CONTINUATION_GAP of the previous session's end continues that workday — a shift
//   split at midnight (23:59 → 00:00) is one workday, never a second YOMIT.
// • Several sessions on the same anchor date are one workday (one YOMIT), with their real combined time.
// • Operational Shabbat (Glow Glamping indicator, NOT statutory weekly rest): a workday anchored on Saturday, or on
//   Friday with work at/after OPERATIONAL_SHABBAT.friday_from. Each qualifying date counts once.
// • Historical Connecteam reference rule: per continuous shift, minutes over the reference threshold (08:24) are
//   overtime — first 2h at 125%, the rest at 150%. A comparison rule only, never a statutory declaration.
import { localDateOf, localToUtcMs, addDays } from './workScheduleReport.js';
import { inMonth } from './payrollHoursCalendar.js';

export const CONTINUATION_GAP_MS = 5 * 60_000;
export const OPERATIONAL_SHABBAT = Object.freeze({ friday_from: '14:00' });
export const HISTORICAL_RULE = Object.freeze({ daily_threshold_minutes: 8 * 60 + 24, first_tier_minutes: 120 });

const weekday = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();

// Verified sessions once each (rows are split per local day), with in-month counted time.
export function verifiedSessionList(worker) {
  const map = new Map();
  for (const day of worker.days || []) for (const r of day.rows) {
    if (r.kind !== 'verified' || r.invalid || !r.start_at || !r.end_at) continue;
    const s = map.get(r.id) || { id: r.id, start: Date.parse(r.start_at), end: Date.parse(r.end_at), counted: 0 };
    s.counted += r.counted_ms || 0;
    map.set(r.id, s);
  }
  return [...map.values()].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

// Continuous shifts: sessions joined while each starts within the gap of the running end.
export function continuousShifts(sessions) {
  const shifts = [];
  for (const s of sessions) {
    const last = shifts.at(-1);
    if (last && s.start - last.end <= CONTINUATION_GAP_MS) { last.sessions.push(s); last.end = Math.max(last.end, s.end); last.counted += s.counted; }
    else shifts.push({ anchor: localDateOf(s.start), start: s.start, end: s.end, counted: s.counted, sessions: [s] });
  }
  return shifts;
}

export function workdays(worker, range) {
  const shifts = continuousShifts(verifiedSessionList(worker));
  const days = new Map(), anchorOf = new Map();
  for (const sh of shifts) {
    for (const s of sh.sessions) anchorOf.set(s.id, sh.anchor);
    if (!inMonth(sh.anchor, range)) continue;
    const d = days.get(sh.anchor) || { date: sh.anchor, first_id: sh.sessions[0].id, end: 0 };
    d.end = Math.max(d.end, sh.end);
    days.set(sh.anchor, d);
  }
  const shabbat = [...days.values()].filter((d) => weekday(d.date) === 6
    || (weekday(d.date) === 5 && d.end > localToUtcMs(d.date, OPERATIONAL_SHABBAT.friday_from)));
  return { days, anchorOf, yomit_ids: [...days.values()].map((d) => d.first_id), shabbat_dates: shabbat.map((d) => d.date),
    shabbat_ids: shabbat.map((d) => d.first_id), continuation_ids: shifts.flatMap((sh) => sh.sessions.slice(1).filter((s) => localDateOf(s.start) !== sh.anchor).map((s) => s.id)) };
}

// Historical Connecteam reference classification, minute-exact (counted in-month time only).
export function historicalHours(worker, range, rule = HISTORICAL_RULE) {
  const out = { worked: 0, normal: 0, ot125: 0, ot150: 0, saturday: 0 };
  const limit = rule.daily_threshold_minutes * 60_000, tier = rule.first_tier_minutes * 60_000;
  for (const sh of continuousShifts(verifiedSessionList(worker))) {
    if (!sh.counted) continue;
    const excess = Math.max(0, sh.counted - limit);
    out.worked += sh.counted; out.normal += sh.counted - excess;
    out.ot125 += Math.min(excess, tier); out.ot150 += Math.max(0, excess - tier);
    for (const s of sh.sessions) for (let date = localDateOf(s.start); date <= localDateOf(s.end - 1); date = addDays(date, 1)) {
      if (weekday(date) !== 6 || !inMonth(date, range)) continue;
      out.saturday += Math.max(0, Math.min(s.end, localToUtcMs(addDays(date, 1))) - Math.max(s.start, localToUtcMs(date)));
    }
  }
  return out;
}