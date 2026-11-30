// Shahaf's historical (Connecteam-era) method — a REFERENCE for reconciliation only, never the payroll total.
// Hourly: normal ×1.00 + OT ×1.25 / ×1.50 by the 08:24 reference rule per continuous shift, + Saturday hours ×0.5
// extra (base already inside the worked hours), + Konan duties. (The October sheet for Itay also counted overtime
// hours inside the 100% base, i.e. twice; this comparison uses the consistent normal + overtime split, like Nadav's.)
// Daily: paid days × wage + Konan + operational Shabbat days × supplement.
// Monthly by hours: hours / divisor × salary + Konan. Monthly full: salary (+ global component) + Konan.
import { countedKonanDates } from './payrollKonan.js';
import { historicalHours, HISTORICAL_RULE } from './payrollWorkdays.js';

const H = 3_600_000;
const line = (code, qty, rate, factor = 1, extra = {}) => ({ code, qty, rate, factor, amount: qty * rate * factor, ...extra });

export function historicalPay(worker, list, range, wd) {
  const inMonth = list.filter((a) => a.effective_from < range.next && (!a.effective_through || a.effective_through >= range.first));
  if (inMonth.length !== 1) return inMonth.length ? { lines: [], total: null, note: 'MULTIPLE_ARRANGEMENTS' } : null;
  const a = inMonth[0], konan = countedKonanDates(worker, range).length, lines = [];
  const t = a.compensation_type;
  if (t === 'HOURLY' && a.hourly_wage) {
    const h = historicalHours(worker, range);
    if (h.normal) lines.push(line('H_NORMAL', h.normal / H, a.hourly_wage, 1));
    if (h.ot125) lines.push(line('H_OT125', h.ot125 / H, a.hourly_wage, 1.25));
    if (h.ot150) lines.push(line('H_OT150', h.ot150 / H, a.hourly_wage, 1.5));
    if (h.saturday) lines.push(line('H_SATURDAY', h.saturday / H, a.hourly_wage, 0.5));
  } else if (t === 'DAILY' && a.daily_wage) {
    if (wd.days.size) lines.push(line('DAYS', wd.days.size, a.daily_wage));
    if (a.shabbat_supplement && wd.shabbat_dates.length) lines.push(line('SHABBAT', wd.shabbat_dates.length, a.shabbat_supplement));
  } else if (t.startsWith('MONTHLY') && a.monthly_salary) {
    if (a.monthly_proration === 'HOURS_WORKED' && a.monthly_hours_divisor) {
      const hours = verifiedHours(worker) / H;
      lines.push(line('MONTHLY_HOURS', hours, a.monthly_salary / a.monthly_hours_divisor, 1, { divisor: a.monthly_hours_divisor, salary: a.monthly_salary }));
    } else lines.push(line('MONTHLY_BASE', 1, a.monthly_salary));
    if (t === 'MONTHLY_WITH_GLOBAL_OVERTIME_COMPONENT' && a.global_overtime_amount) lines.push(line('GLOBAL_COMPONENT', 1, a.global_overtime_amount));
  } else return { lines: [], total: null, note: 'NO_RATE' };
  if (konan && a.night_shift_allowance) lines.push(line('KONAN', konan, a.night_shift_allowance));
  return { lines, total: lines.reduce((n, l) => n + l.amount, 0), threshold_minutes: HISTORICAL_RULE.daily_threshold_minutes };
}

const verifiedHours = (worker) => worker.hours?.verified || 0;