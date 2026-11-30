const nis = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });

// Base salary + fixed global component = agreed monthly total; explains what the component does and does not cover.
export default function GlobalTotal({ form }) {
  const base = Number(form.monthly_salary) || 0, global = Number(form.global_overtime_amount) || 0;
  return (
    <div className="space-y-1 rounded-xl bg-cream-deep/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground sm:col-span-2">
      <p className="text-sm text-foreground">שכר בסיס {nis.format(base)} + רכיב גלובלי קבוע {nis.format(global)} = <b>{nis.format(base + global)}</b> לחודש</p>
      <p>הרכיב הגלובלי הוא תשלום חודשי קבוע, לא תשלום לכל שעה. בהכנת השכר משווים אותו לשווי השעות הנוספות בפועל, ומוסיפים הפרש רק אם השווי גבוה מהרכיב. עבודה במנוחה שבועית ושעות מעבר למכוסה מסומנות לבדיקה.</p>
    </div>
  );
}