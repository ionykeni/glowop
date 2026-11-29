import { XLSX_STYLE as S } from '../../lib/xlsxWriter.js';

const column = (key, title, width, type, style) => ({ key, title, width, type, style });
const hours = (key, title, style) => column(key, title, Math.max(14, title.length + 2), 'hours', style);
const count = (key, title, style) => column(key, title, 11, 'count', style);
const ot = (key, title) => hours(key, title, S.headerOvertime);

export function connecteamColumns(has) {
  return [column('date', 'Start Date', 16), column('start', 'In', 10), column('end', 'Out', 21), hours('ms', 'Shift Hours'),
    hours('daily', 'Daily Total Hours'), count('yomit', 'YOMIT', S.headerYomit), count('night', 'NIGHT', S.headerNight), count('shabbat', 'SHABBAT', S.headerRest),
    hours('paid', 'Total Paid Hours', S.headerPaid), hours('regular', 'Total Regular Hours', S.headerPaid),
    ot('overtime125', 'Overtime x1.25'), ot('overtime150', 'Overtime x1.5'),
    ...(has('weekly_rest_ot175') ? [ot('weekly_rest_ot175', 'Overtime x1.75')] : []), ot('weekly_rest_ot200', 'Overtime x2.0'),
    ot('overtime', 'Total Overtime'), hours('base', 'Base Rate Hours', S.headerPaid),
    ...(has('weekly_rest') ? [hours('weekly_rest', 'Weekly Rest x1.5', S.headerRest)] : []), ...(has('holiday') ? [ot('holiday', 'Holiday Hours')] : []),
    column('employeeNote', 'Employee Notes', 27), column('managerNote', 'Manager Notes', 27)];
}