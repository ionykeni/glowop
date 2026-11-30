import { History } from "lucide-react";
import { fmtDateTime, fmtDay } from "@/lib/attendanceFormat";
import { CHANGE_MODE_LABELS } from "@/lib/employmentLabels";

// Makes a recalculated preview distinguishable from earlier calculations/exports of the same month.
export default function PayrollCorrectionsNotice({ corrections = [], workers = [], generatedAt }) {
  if (!corrections.length) return null;
  const name = (id) => workers.find((w) => w.id === id)?.full_name || "עובד";
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="h-4 w-4" />תנאי ההעסקה לחודש זה שונו</p>
      <p className="mb-2">ההכנה מחושבת מחדש לפי התנאים העדכניים ({fmtDateTime(generatedAt)}). חישובים וקבצי Excel שהופקו לפני מועד השינוי מבוססים על התנאים הקודמים. רשומות הנוכחות לא שונו.</p>
      <ul className="space-y-1">
        {corrections.map((c) => (
          <li key={c.id}>{fmtDateTime(c.changed_at)} · {name(c.worker_profile_id)} · {CHANGE_MODE_LABELS[c.mode]}{c.retroactive ? " (רטרואקטיבי)" : ""} מ־{fmtDay(c.affected_from)} · {c.editor_name}{c.reason ? ` · ${c.reason}` : ""}</li>
        ))}
      </ul>
    </div>
  );
}