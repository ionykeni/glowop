import { COMPENSATION_LABELS } from "@/lib/employmentLabels";
import { decimalText, duration } from "@/components/attendance/payrollPresentation";
import { PAY_FLAGS, money, unpricedText } from "./payPrepLabels";
import GlobalOvertimeCheck from "./GlobalOvertimeCheck";

const td = "whitespace-nowrap px-2.5 py-2 tabular-nums";
const H = ({ ms }) => <><bdi dir="ltr">{duration(ms)}</bdi><small className="block text-[11px] text-muted-foreground">{decimalText(ms)}</small></>;
export const LEGAL_COLS = ["regular", "overtime125", "overtime150", "weekly_rest", "weekly_rest_ot175", "weekly_rest_ot200"];

export default function PayPrepRow({ p }) {
  const types = [...new Set(p.lines.map((l) => COMPENSATION_LABELS[l.compensation_type]))].join(" / ") || "לא הוגדר";
  const other = p.flags.filter((f) => !p.unpriced.some((u) => u.code === f));
  return <>
    <tr className="border-t border-warm-line/60 align-top">
      <td className="px-2.5 py-2 font-semibold">{p.full_name}<small className="block font-normal text-muted-foreground">{types}</small></td>
      <td className={td}><H ms={p.hours.verified} /></td>
      {LEGAL_COLS.map((k) => <td key={k} className={td}><H ms={p.legal[k]} /></td>)}
      <td className={td}>{p.daily_shifts}</td>
      <td className={td}>{p.night_shifts ?? "—"}</td>
      <td className={td}>{money(p.night_allowance)}</td>
      <td className={td}>{money(p.base_pay)}{p.global_overtime_pay > 0 && <small className="block text-muted-foreground">רכיב גלובלי: {money(p.global_overtime_pay)}</small>}</td>
      <td className={td}>{money(p.premium_pay)}</td>
      <td className={td}>{money(p.calculated_pay)}{p.total_pay == null && <small className="block text-[11px] text-amber-800">הערכה חלקית</small>}</td>
      <td className={`${td} font-semibold`}>{p.total_pay == null ? <span className="text-xs font-normal text-muted-foreground">לא נקבע</span> : money(p.total_pay)}</td>
      <td className="px-2.5 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${p.complete ? "bg-sage text-sage-foreground" : "bg-amber-50 text-amber-800"}`}>{p.complete ? "ללא חוסרים ידועים" : "טיוטה"}</span></td>
    </tr>
    {(p.unpriced.length > 0 || other.length > 0 || p.global_component != null) && <tr><td colSpan={16} className="space-y-1 px-2.5 pb-2 text-xs">
      <GlobalOvertimeCheck p={p} />
      {p.unpriced.length > 0 && <p className="text-amber-900"><b>לא תומחר: </b>{unpricedText(p.unpriced)}</p>}
      {other.length > 0 && <p className="text-muted-foreground">{other.map((f) => PAY_FLAGS[f] || f).join(" · ")}</p>}
    </td></tr>}
  </>;
}