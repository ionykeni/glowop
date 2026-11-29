import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';

const DAY = 86_400_000, EPOCH = Date.UTC(1899, 11, 30);
const israel = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, hourCycle: 'h23' });
export function parts(iso) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return [];
  const p = Object.fromEntries(israel.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return [`${p.year}-${p.month}-${p.day}`, `${p.hour}:${p.minute}:${p.second}.${p.fractionalSecond}`];
}
export const dateCell = (date) => ({ v: (Date.parse(`${date}T00:00:00Z`) - EPOCH) / DAY, s: S.date });
export function clockCell(iso, date) {
  const [local, time] = parts(iso);
  if (!local) return null;
  const v = Date.parse(`${local}T${time}Z`);
  return { v: local === date ? (v - Date.parse(`${local}T00:00:00Z`)) / DAY : (v - EPOCH) / DAY, s: local === date ? S.clock : S.datetime };
}
export const dur = (ms, s = S.duration) => ms == null ? null : { v: ms / DAY, s };
export const tx = (text, s) => text == null || text === '' ? null : { text, s };
export const row = (...cells) => ({ cells });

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