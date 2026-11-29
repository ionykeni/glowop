import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';
import { PAYROLL_KIND, PAYROLL_LEGAL, PAYROLL_REASONS, PAYROLL_REQUEST_TYPES, requestStatus } from './payrollPresentation.js';
import { dateCell, weekday, clockCell, auditTime, dur, tx, row, line, metric, wrapLines } from './payrollWorkbookCells.js';

const categories = (legal, includeRegular = true) => Object.entries(PAYROLL_LEGAL).filter(([k]) => legal?.[k] > 0 && (includeRegular || k !== 'regular'));
const issue = (r) => [r.estimated_end ? 'נסגר אוטומטית; יציאה משוערת' : r.corrected && r.kind === 'verified' ? 'תוקן ואומת' : PAYROLL_KIND[r.kind], r.invalid && 'זמנים חסרים או לא תקינים', r.overlap && 'חפיפה; נספר פעם אחת', r.day_ms !== r.session_ms && !r.invalid && 'חלק המשמרת ביום זה'].filter(Boolean).join(' · ');
const audit = (r) => [r.original_start_at && r.original_start_at !== r.start_at && `כניסה מקורית: ${auditTime(r.original_start_at)}`, r.original_end_at && r.original_end_at !== r.end_at && `יציאה מקורית: ${auditTime(r.original_end_at)}`, r.employee_note && `עובד: ${r.employee_note}`, r.manager_note && `מנהל: ${r.manager_note}`].filter(Boolean);

export function attendanceRows(worker) {
  return worker.days.flatMap((d) => {
    const rows = d.rows.map((r, i) => {
      const notes = [d.rows.length > 1 ? `רשומה ${i + 1} · ${issue(r)}` : issue(r), ...audit(r)].join('\n');
      return { cells: [dateCell(d.date), weekday(d.date), clockCell(r.start_at, d.date), clockCell(r.end_at, d.date),
        r.kind === 'verified' ? dur(r.counted_ms) : null, tx(notes, r.kind === 'verified' && !r.overlap ? S.note : S.review)], height: Math.min(400, Math.max(20, wrapLines(notes, 35) * 14 + 5)) };
    });
    if (d.rows.length > 1 && d.hours.verified > 0) rows.push(metric('סה״כ מאומת ליום', dur(d.hours.verified, S.totalDuration)));
    // Show category quantities only where a day differs from entirely ordinary work.
    if (categories(d.legal, false).length) {
      if (d.rows.some((r) => r.legal)) d.rows.forEach((r, i) => {
        for (const [k, text] of categories(r.legal)) rows.push(metric(`רשומה ${i + 1} · ${text}`, dur(r.legal[k]), S.note));
      });
      else for (const [k, text] of categories(d.legal)) rows.push(metric(`סיווג יומי · ${text}`, dur(d.legal[k]), S.note));
    }
    return rows;
  });
}

export function attendanceTotals(w, label = 'סה״כ מאומת לחודש') {
  return [metric(label, dur(w.hours.verified, S.totalDuration)), metric('ימי נוכחות עם שעות מאומתות', w.worked_days),
    ...categories(w.legal).map(([k, text]) => metric(text, dur(w.legal[k]), k === 'unresolved' ? S.review : S.note)),
    ...[['active', 'זמן פעיל (משוער)'], ['unverified', 'זמן לא מאומת (לא לשכר)'], ['pending', 'זמן ברשומות עם תיקון ממתין']].filter(([k]) => w.hours[k]).map(([k, text]) => metric(text, dur(w.hours[k]), S.review)),
    ...(w.pending_count ? [metric('בקשות תיקון פתוחות', w.pending_count, S.review)] : [])];
}

export function attendanceExceptions(w) {
  const entries = [
    ...w.days.flatMap((d) => d.rows.filter((r) => r.kind !== 'verified' || r.invalid || r.overlap).map((r) => line(`${d.date} | רשומה ${r.id} | ${issue(r)} · לבדוק בבקשות ותיקונים`, S.review))),
    ...w.pending.map((p) => line(`${p.date} | בקשה ${p.id}${p.record_id ? ` / רשומה ${p.record_id}` : ''} | ${PAYROLL_REQUEST_TYPES[p.type] || p.type}: ${requestStatus(p)} · ${[auditTime(p.start_at), auditTime(p.end_at)].filter(Boolean).join(' → ')}${p.employee_note ? ` · עובד: ${p.employee_note}` : ''}`, S.review)),
  ];
  const legal = w.review_weeks.flatMap(({ week, reasons, affected }) => reasons.map((r) =>
    line(`שבוע ${week} | ${PAYROLL_REASONS[r] || r}${affected?.[r]?.length ? ` תאריכים: ${affected[r].join(', ')}` : ''}`, S.review)));
  return [...(entries.length ? [line('חריגי נוכחות · לבדיקה בנפרד', S.section), ...entries] : []),
    ...(legal.length ? [line('חריגי סיווג · לבדיקת חשב שכר', S.section), ...legal] : [])];
}