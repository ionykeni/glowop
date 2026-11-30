import { MATH_HE, RULE_GAP_LABELS, mathText } from "./payMathLabels";
import { money } from "./payPrepLabels";

// The arithmetic behind the calculated amount, one chip per priced component, in the payroll workbook's style.
export default function PayMath({ p }) {
  if (!p.math.length && !p.rule_gaps.length) return null;
  return (
    <div className="space-y-1">
      {p.math.length > 0 && <div className="flex flex-wrap items-center gap-1.5">
        {p.math.map((m, i) => <span key={i} className="rounded-lg bg-cream px-2 py-0.5"><b className="font-semibold">{MATH_HE[m.code] || m.code}:</b> <bdi dir="ltr" className="tabular-nums">{mathText(m)}</bdi></span>)}
        <span className="rounded-lg bg-sage px-2 py-0.5 font-semibold text-sage-foreground">= {money(p.calculated_pay)}{p.total_pay == null ? " (טרם סופי)" : ""}</span>
      </div>}
      {p.shabbat_unconfirmed > 0 && <p className="text-amber-900">{p.shabbat_unconfirmed} משמרות ביום המנוחה או בערבו טרם סווגו – תוספת שבת לא נספרה עבורן.</p>}
      {p.rule_gaps.length > 0 && <p className="text-amber-900"><b>להשלמת סיווג שעות נוספות/שבת: </b>{p.rule_gaps.map((g) => RULE_GAP_LABELS[g] || g).join(" · ")} – ניהול עובדים ← תנאי העסקה ושכר ← הגדרות מתקדמות.</p>}
    </div>
  );
}