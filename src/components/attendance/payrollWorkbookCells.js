import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';
import { WORKER_TEAMS } from '../../lib/workScheduleConfig.js';

const DAY = 86_400_000, EPOCH = Date.UTC(1899, 11, 30);
const israel = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hourCycle: 'h23' });
export function parts(iso) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return [];
  const p = Object.fromEntries(israel.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return [`${p.year}-${p.month}-${p.day}`, `${p.hour}:${p.minute}:${p.second}.${p.fractionalSecond}`];
}
export const dateCell = (date, short = true) => ({ v: (Date.parse(`${date}T00:00:00Z`) - EPOCH) / DAY, s: short ? S.shortDate : S.date });
export const weekday = (date) => ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'][new Date(`${date}T00:00:00Z`).getUTCDay()];
export function clockCell(iso, date) {
  const [local, time] = parts(iso);
  if (!local) return null;
  const v = Date.parse(`${local}T${time}Z`);
  return { v: local === date ? (v - Date.parse(`${local}T00:00:00Z`)) / DAY : (v - EPOCH) / DAY, s: local === date ? S.clock : S.shortDatetime };
}
export const auditTime = (iso) => { const [d, t] = parts(iso); return d ? `${d} ${t.slice(0, 5)}` : ''; };
export const dur = (ms, s = S.duration) => ms == null ? null : { v: ms / DAY, s };
export const decimalHours = (ms) => ms / 3_600_000;
export const teamName = (id) => WORKER_TEAMS.find((t) => t.id === id)?.label || 'אחר';
export const tx = (text, s) => ({ text, s });
export const row = (...cells) => ({ cells });
export const line = (text, s = S.note) => ({ cells: [tx(text, s)], merge: 6, height: Math.min(400, Math.max(s === S.title ? 24 : 20, 4 + wrapLines(text, 82) * 15)) });
export const metric = (text, value, s = S.totalText, note = '') => ({ cells: [tx(text, s), null, null, null, value, note], merge: 4 });
export const wrapLines = (value, limit) => String(value || '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / limit)), 0);
export const tableHead = row(...['תאריך', 'יום', 'כניסה', 'יציאה', 'שעות', 'הערות / סטטוס'].map((x) => tx(x, S.header)));

export function uniqueSheetName(name, used) {
  const clean = String(name || '').replace(/[\\/:?*\[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '').trim() || 'עובד';
  const trim = (text, max) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').replace(/[\s']+$/, '');
  let sheet = trim(clean, 31), i = 1;
  while (used.has(sheet.toLowerCase()) || sheet.toLowerCase() === 'history') {
    const suffix = ` (${++i})`;
    sheet = trim(clean, 31 - suffix.length) + suffix;
  }
  used.add(sheet.toLowerCase());
  return sheet;
}