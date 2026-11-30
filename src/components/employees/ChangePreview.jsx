import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDay } from "@/lib/attendanceFormat";
import { COMPENSATION_LABELS, IMPACT_LABELS } from "@/lib/employmentLabels";

const range = (r) => `${fmtDay(r.from)} – ${r.through ? fmtDay(r.through) : "ללא תאריך סיום"}`;

// Shows exactly what the change does to existing periods before anything is saved.
export default function ChangePreview({ preview, confirmRetro, setConfirmRetro, reasonMissing, error, pending, onApply, onBack }) {
  return (
    <div className="space-y-3 rounded-2xl border border-warm-line/70 bg-cream/60 p-4 text-sm">
      <h3 className="text-base">בדיקת השינוי לפני שמירה</h3>
      {preview.new_period && <p>תנאים חדשים בתוקף: <b>{range(preview.new_period)}</b></p>}
      {preview.impacts.length > 0 && <ul className="space-y-1.5">
        {preview.impacts.map((i) => (
          <li key={`${i.kind}-${i.id}`} className="rounded-xl bg-card px-3 py-2">
            <b>{COMPENSATION_LABELS[i.compensation_type]}</b> ({range(i.was)}) — {IMPACT_LABELS[i.kind]}
            {i.parts.length > 0 && i.kind !== "CORRECTED" && <span className="text-muted-foreground"> · אחרי השינוי: {i.parts.map(range).join(" ו־")}</span>}
          </li>
        ))}
      </ul>}
      {preview.gaps.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <AlertTriangle className="me-1 inline h-3.5 w-3.5" />אחרי השינוי לא יהיו תנאי העסקה בתקופות: {preview.gaps.map(range).join(", ")}
      </p>}
      {preview.retroactive && <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <input type="checkbox" className="mt-0.5" checked={confirmRetro} onChange={(e) => setConfirmRetro(e.target.checked)} />
        השינוי חל מ־{fmtDay(preview.affected_from)}, תאריך שכבר עבר. אני מאשר/ת שינוי רטרואקטיבי; הכנת השכר תחושב מחדש, ודוחות שהופקו לפני כן מבוססים על התנאים הקודמים.
      </label>}
      {reasonMissing && <p className="text-xs text-red-700">יש לציין סיבה לשינוי בטופס.</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" className="rounded-full" disabled={pending || reasonMissing || (preview.retroactive && !confirmRetro)} onClick={onApply}>{pending && <Loader2 className="animate-spin" />}אישור ושמירה</Button>
        <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onBack}>חזרה לעריכה</Button>
      </div>
    </div>
  );
}