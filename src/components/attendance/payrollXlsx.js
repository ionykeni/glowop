import { buildXlsx } from "../../lib/xlsxWriter.js";
import { payrollSheets } from "./payrollWorkbookLayout.js";

export const payrollWorkbook = (report, label) => buildXlsx(payrollSheets(report, label));
export const payrollXlsxName = (report, prefix = "דוח-שעות-לשכר") => `${prefix}-${report.month}${report.worker_id ? `-${report.workers[0]?.full_name || "עובד"}` : "-כל-העובדים"}.xlsx`
  .replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "-");