import { COMPENSATION_LABELS } from "@/lib/employmentLabels";
import { decimalText, duration } from "@/components/attendance/payrollPresentation";
import { PAY_FLAGS, money } from "./payPrepLabels";

const td = "whitespace-nowrap px-2.5 py-2 tabular-nums";
const H = ({ ms }) => <><bdi dir="ltr">{duration(ms)}</bdi><small className="block text-[11px] text-muted-foreground">{decimalText(ms)}</small></>;
export const LEGAL_COLS = ["regular", "overtime125", "overtime150", "weekly_rest", "weekly_rest_ot175", "weekly_rest_ot200"];

export default function PayPrepRow({ p }) {
  const types = [...new Set(p.lines.map((l) => COMPENSATION_LABELS[l.compensation_type]))].join(" / ") || "לא הוגדר";
  return <>
    <tr className="border-t border-warm-line/60 align-top">
      <td className="px-2.5 py-2 font-semibold">{p.full_name}<small className="block font-normal text-muted-foreground">{types}</small></td>
      <td className={td}><H ms={p.hours.verified} /></td>
      {LEGAL_COLS.map((k) => <td key={k} className={td}><H ms={p.legal[k]} /></td>)}
      <td className={td}>{p.daily_shifts}</td>
      <td className={td}>{p.night_shifts ?? "—"}</td>
      <td className={td}>{money(p.night_allowance)}</td>
      <td className={td}>{money(p.base_pay)}</td>
      <td className={td}>{money(p.premium_pay)}</td>
      <td className={`${td} font-semibold`}>{money(p.total_pay)}</td>
      <td className="px-2.5 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${p.complete ? "bg-sage text-sage-foreground" : "bg-amber-50 text-amber-800"}`}>{p.complete ? "ללא חוסרים ידועים" : "טיוטה"}</span></td>
    </tr>
    {p.flags.length > 0 && <tr><td colSpan={15} className="px-2.5 pb-2 text-xs text-amber-900">{p.flags.map((f) => PAY_FLAGS[f] || f).join(" · ")}</td></tr>}
  </>;
}