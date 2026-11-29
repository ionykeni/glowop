import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';
import { compensationText } from '../../lib/employmentLabels.js';
import { attendanceRows, attendanceTotals, attendanceExceptions } from './payrollWorkbookAttendance.js';
import { dateCell, parts, teamName, line, metric, tableHead, uniqueSheetName } from './payrollWorkbookCells.js';

const columns = [12, 7, 16, 16, 14, 45];
const allName = 'כל העובדים';
const policy = 'זמן ישראל. מוצג זמן מאומת לתאריך, ללא חפיפה כפולה וללא ניכוי הפסקות שלא תועדו. תצוגה עד לדקה; הערכים שומרים את דיוק המקור. לשעות עשרוניות: כפלו את משך הזמן ב־24.';
const hasActivity = (w) => w.days.length > 0 || w.pending_count > 0;

export function payrollSheets(report, label, confidential) {
  const { employeeRows, totalRows, includeWorker, teams } = confidential || {};
  const month = label || new Intl.DateTimeFormat('he-IL', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${report.month}-01T00:00:00Z`));
  const generated = parts(report.generated_at)[0];
  const header = (title) => [line(title, S.title), line('Glow Glamping | חוות אהרונסון'),
    metric(`חודש: ${month}`, generated ? dateCell(generated, false) : null, S.note, 'תאריך הפקה'), line(policy),
    ...(confidential ? [line('חסוי · הכנת שכר בלבד, לא תלוש שכר', S.review)] : [])];
  const workers = report.workers.filter((w) => report.worker_id || hasActivity(w) || includeWorker?.(w));
  const noActivity = report.workers.filter((w) => !hasActivity(w)).map((w) => w.full_name);
  const section = (w, individual) => {
    const role = individual ? line(`צוות: ${teamName(w.team)} · סוג שכר: ${compensationText(w.employment)}`) : line(`${w.full_name} | ${teamName(w.team)}`, S.section);
    const summary = attendanceTotals(w);
    return [role, ...(individual ? [summary[0], summary[1]] : []), tableHead,
      ...(w.days.length ? attendanceRows(w) : [line('אין רשומות נוכחות בחודש זה')]),
      ...summary, ...(employeeRows?.(w) || []), ...attendanceExceptions(w)];
  };
  const used = new Set(report.worker_id ? [] : [allName]);
  const individual = workers.map((w) => {
    const intro = header(w.full_name), freeze = intro.length + 4;
    return { name: uniqueSheetName(w.full_name, used), columns, freeze, printRows: freeze, rows: [...intro, ...section(w, true)] };
  });
  if (report.worker_id && individual.length) return individual;
  const intro = header('דוח שעות עבודה');
  const attendanceTeams = (report.teams || []).filter((t) => Object.values(t.hours).some(Boolean) || t.pending_count);
  const issues = workers.filter((w) => w.pending_count || w.review_weeks.length || w.hours.unverified || w.hours.active);
  const overview = { name: allName, columns, freeze: intro.length + 1, printRows: intro.length + 1, rows: [...intro, tableHead,
    ...(workers.length ? workers.flatMap((w) => section(w, false)) : [line('אין פעילות בחודש זה')]),
    ...attendanceTeams.flatMap((t) => [line(`סה״כ צוות · ${teamName(t.team)}`, S.section), ...attendanceTotals(t), ...(totalRows?.(teams?.find((x) => x.team === t.team) || null) || [])]),
    ...(teams || []).filter((t) => !attendanceTeams.some((x) => x.team === t.team)).flatMap((t) => [line(`סה״כ צוות · ${teamName(t.team)}`, S.section), ...totalRows(t)]),
    line('סה״כ כל העובדים', S.section), ...attendanceTotals(report.team), ...(totalRows?.() || []),
    ...(issues.length ? [line('עובדים עם חריגים · הפירוט בסעיף העובד', S.section), ...issues.map((w) => line(w.full_name))] : []),
    ...(noActivity.length ? [line('ללא פעילות נוכחות בחודש', S.section), ...noActivity.map((n) => line(n))] : [])] };
  return [overview, ...individual];
}