import { Loader2, CheckCircle2 } from "lucide-react";
import ReviewItem from "./ReviewItem";
import { useReviewQueue } from "@/hooks/useAttendance";

// Unresolved 13-hour automatic closures (all dates). Hours here are not verified until a manager decides.
export default function ReviewQueue({ focusId }) {
  const { data, isLoading, error } = useReviewQueue();
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  const items = data?.items || [];
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground px-1">משמרות שנסגרו אוטומטית לאחר 13 שעות. עד להחלטת מנהל הן אינן נספרות כשעות מאומתות לשכר.</p>
      {items.length === 0 ? (
        <div className="att-card p-8 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-sage-foreground" />
          <p className="text-sm font-semibold">אין משמרות הממתינות לבדיקה</p>
        </div>
      ) : (
        <div className="att-card overflow-hidden">
          <p className="att-head text-red-700">
            <span>נסגרו אוטומטית — ממתינות להחלטה</span>
            <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-card px-2 text-xs tabular-nums ring-1 ring-warm-line/60">{items.length}</span>
          </p>
          <div className="att-divide">
            {items.map((r) => <ReviewItem key={r.id} item={r} focused={r.id === focusId} />)}
          </div>
        </div>
      )}
      {data?.limited && <p className="text-xs text-amber-700">מוצגות 500 המשמרות האחרונות בלבד.</p>}
    </div>
  );
}