import { Money } from "./CompensationFields";

// Optional fixed כוננות allowance per confirmed on-call duty. Duties are marked by a manager in Stopper, never inferred from hours.
export default function NightAllowanceFields({ form, set }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Money label="תוספת כוננות למשמרת (₪)" value={form.night_shift_allowance} onChange={set("night_shift_allowance")} />
      <p className="self-end rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        סכום קבוע לכל כוננות שסומנה ע״י מנהל בסטופר, ללא תלות בשעות עבודה בפועל. נפרד מתוספות עבודת לילה, שעות נוספות ומנוחה שבועית.
      </p>
    </div>
  );
}