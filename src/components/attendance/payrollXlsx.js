import { buildXlsx } from "../../lib/xlsxWriter.js";
import { payrollSheets } from "./payrollWorkbookLayout.js";

export const payrollWorkbook = (report) => buildXlsx(payrollSheets(report));
export const payrollXlsxName = (report, prefix = 'Attendance', draft = report.payroll_ready !== true) =>
  `${prefix}-${draft ? 'DRAFT-' : ''}${report.month}-${report.worker_id ? report.workers[0]?.full_name || 'Employee' : 'All-Employees'}.xlsx`
    .replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-');