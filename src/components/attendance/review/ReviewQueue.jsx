import { Loader2, Clock3 } from "lucide-react";
import ReviewItem from "./ReviewItem";
import { useReviewQueue } from "@/hooks/useAttendance";

// Section B of "בקשות ותיקונים": unresolved 13-hour automatic closures (all dates).
// Hours here are not verified until a manager decides.
export default function ReviewQueue({ focusId }) {
  const { data, isLoading, error } = useReviewQueue();
  const items = data?.items || [];
  return (
    <section className="rounded-3xl border border-amber-200/60 bg-amber-50/40 p-3 sm:p-4 space-y-3">
      <h2 className="flex items-center gap-2 px-1 text-sm font-semibold">
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-100/70 text-amber-700"><Clock3 className="h-4 w-4" /></span>
        משמרות שנסגרו אוטומטית
        {items.length > 0 && <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-bold text-amber-800 tabular-nums">{items.length}</span>}
      </h2>
      <p className="text-xs text-muted-foreground px-1">נסגרו לאחר 13 שעות ללא יציאה. עד להחלטת מנהל אינן נספרות כשעות מאומתות לשכר.</p>
      {isLoading && <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>}
      {error && <p className="text-sm text-destructive px-1">{error.message}</p>}
      {data && (items.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">אין משמרות הממתינות לבדיקה</p>
      ) : (
        <div className="att-card overflow-hidden att-divide">
          {items.map((r) => <ReviewItem key={r.id} item={r} focused={r.id === focusId} />)}
        </div>
      ))}
      {data?.limited && <p className="text-xs text-amber-700 px-1">מוצגות 500 המשמרות האחרונות בלבד.</p>}
    </section>
  );
}