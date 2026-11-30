import { Money } from "./CompensationFields";

// Optional fixed כוננות allowance per confirmed on-call duty. Duties are marked by a manager in Stopper, never inferred from hours.
export default function NightAllowanceFields({ form, set }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Money label="תוספת כוננות למשמרת (₪)" value={form.night_shift_allowance} onChange={set("night_shift_allowance")} />
      <Money label="תוספת שבת למשמרת (₪)" value={form.shabbat_supplement} onChange={set("shabbat_supplement")} />
      <p className="rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">
        כוננות: סכום קבוע לכל כוננות שסומנה ע״י מנהל בסטופר. שבת: סכום חוזי קבוע לכל משמרת שכוללת שעות מנוחה שבועית שסווגו – בנוסף לתשלום לפי החוק, לא במקומו.
      </p>
    </div>
  );
}