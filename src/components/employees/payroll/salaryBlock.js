// SALARY CALCULATION, SHAHAF HISTORICAL METHOD and REVIEW rows written directly under an employee's Monthly Total.
// Columns: A label · B quantity · C unit · D rate (₪) · E multiplier · F amount (₪, live formula =B×D×E) · G explanation.
import { XLSX_STYLE as S } from '../../../lib/xlsxWriter.js';
import { dur, tx } from '../../attendance/payrollWorkbookCells.js';
import { payrollExceptions } from './payPrepWorkbookExceptions.js';
import { SALARY_LABEL, PENDING_LABEL } from './salaryLabels.js';

const H = 3_600_000, WIDTH = 17;
const fill = (cells) => [...cells, ...Array(Math.max(0, WIDTH - cells.length)).fill(null)];
const num = (v, s) => (v == null ? null : { v, s });
const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const dd = (date) => date.split('-').reverse().slice(0, 2).join('/');

// One priced line. Monthly proration writes the hourly/daily equivalent as a live formula (salary / divisor).
function priced(m, n) {
  const [label, unit] = SALARY_LABEL[m.code] || [m.code, ''];
  if (m.code === 'GLOBAL_DIFFERENCE') return fill([tx(label), null, null, null, null, num(m.amount, S.money), tx(`Actual overtime value ${fmt.format(m.value)} − fixed component ${fmt.format(m.component)}`)]);
  const qty = m.qty ?? 1, factor = m.factor ?? 1;
  const rate = m.code === 'MONTHLY_HOURS' ? { f: `${m.salary}/${m.divisor}`, v: m.salary / m.divisor, s: S.money }
    : m.code === 'MONTHLY_DAYS' ? { f: `${m.salary}/${m.of}`, v: m.salary / m.of, s: S.money } : num(m.rate ?? m.amount, S.money);
  const note = m.code === 'MONTHLY_HOURS' ? `${fmt.format(qty)} h / ${m.divisor} × ${fmt.format(m.salary)}` : m.code === 'MONTHLY_DAYS' ? `${qty} / ${m.of} days × ${fmt.format(m.salary)}` : null;
  return fill([tx(label), num(qty, unit === 'hours' ? S.decimal : S.count), tx(unit), rate, num(factor, S.decimal),
    { f: `B${n}*D${n}*E${n}`, v: m.amount, s: S.money }, tx(note)]);
}
const pending = (label, note, ms) => fill([tx(label), ms ? num(ms / H, S.decimal) : null, tx(ms ? 'hours' : ''), null, null, tx('PENDING', S.pending), tx(note)]);
const section = (title, heads = []) => fill([tx(title, S.section), ...heads.map((h) => tx(h, S.section))]);

function pendingLines(p) {
  const out = p.unpriced.filter((u) => u.code !== 'PREMIUM_UNKNOWN' || u.ms).map((u) => pending(PENDING_LABEL[u.code] || u.code,
    u.code === 'PREMIUM_UNKNOWN' ? 'Priced at 100% only. Daily/weekly overtime and weekly-rest rules are not set in employment terms.' : 'Requires payroll review', u.ms));
  if (p.flags.includes('KONAN_RATE')) out.push(pending('Konan duties (no Konan rate)', 'Duties counted from the published schedule; no rate in employment terms'));
  if (p.konan_uncovered) out.push(fill([tx('Konan duties (no arrangement)'), num(p.konan_uncovered, S.count), tx('duties'), null, null, tx('PENDING', S.pending), tx('No effective employment arrangement on these dates')]));
  if (p.flags.includes('SHABBAT_STATUTORY')) out.push(pending('Statutory weekly-rest difference', 'The contractual Shabbat supplement does not replace statutory weekly-rest pay; compare once rules are set'));
  return out;
}

// Returns rows; `at` is the 1-based sheet row of the first returned row (formulas use absolute row numbers).
export function salaryRows(w, p, at) {
  const rows = [], add = (cells, style = {}) => { rows.push({ cells, band: 'body', ...style }); return at + rows.length - 1; };
  add(section('SALARY CALCULATION', ['Quantity', 'Unit', 'Rate', 'Multiplier', 'Amount', 'How calculated']));
  const first = at + rows.length;
  for (const m of p.math) add(priced(m, at + rows.length));
  for (const cells of pendingLines(p)) add(cells);
  const last = at + rows.length - 1;
  const status = p.total_pay != null ? 'All components calculated; requires payroll approval' : 'DRAFT: PENDING items are not included; not final';
  const suggested = add(fill([tx('SUGGESTED SALARY', S.suggestedText), null, null, null, null,
    { f: last >= first ? `SUM(F${first}:F${last})` : '0', v: p.calculated_pay || 0, s: S.suggestedIls }, tx(status, p.total_pay != null ? S.suggestedText : S.pending)]), { band: 'total' });
  const h = p.historical;
  if (h) {
    add(section('SHAHAF HISTORICAL METHOD', ['', '', '', '', 'Amount', 'Reference only, not the payroll total']));
    if (!h.lines.length) add(fill([tx(h.note === 'MULTIPLE_ARRANGEMENTS' ? 'Several arrangements this month; compare per period' : 'No rate configured')]));
    const hf = at + rows.length;
    for (const m of h.lines) add(priced(m, at + rows.length));
    if (h.lines.length) {
      const total = add(fill([tx('Historical-method total', S.totalText), null, null, null, null, { f: `SUM(F${hf}:F${at + rows.length - 1})`, v: h.total, s: S.totalIls },
        tx(h.lines.some((l) => l.code.startsWith('H_')) ? 'Overtime by the 08:24 Connecteam reference rule per continuous shift; normal + overtime split (base not counted twice)' : '')]));
      add(fill([tx('Difference vs suggested'), null, null, null, null, { f: `F${total}-F${suggested}`, v: h.total - (p.calculated_pay || 0), s: S.money }, tx('Explained by the PENDING / statutory items above')]));
    }
  }
  const excluded = (w.konan_duties || []).filter((d) => d.excluded);
  const shown = new Set([...p.unpriced.map((u) => u.code), 'KONAN_RATE', 'SHABBAT_STATUTORY']);
  const issues = payrollExceptions(w, { ...p, unpriced: [], flags: p.flags.filter((c) => !shown.has(c)) });
  if (issues.length || excluded.length) {
    add(section('REVIEW'));
    for (const d of excluded) add(fill([tx(`Konan ${dd(d.date)} excluded (not performed): ${d.reason}${d.excluded_by ? ` · ${d.excluded_by}` : ''}`, S.pending)]));
    for (const i of [...new Map(issues.map((x) => [x.issue, x])).values()]) add(fill([tx(i.issue), null, null, null, null, dur(i.ms)]));
  }
  return rows;
}