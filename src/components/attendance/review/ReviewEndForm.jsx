import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useResolveAutoClose } from "@/hooks/useAttendance";
import { fmtTime, fmtMinutes } from "@/lib/attendanceFormat";

const toMin = (t) => t.split(":").map(Number).reduce((h, m) => h * 60 + m);

// Verified exit (HH:mm, Israel time). An exit at or before the start time means the next day; later than 13h is allowed with a reason.
export default function ReviewEndForm({ item, onDone }) {
  const [endTime, setEndTime] = useState(fmtTime(item.end_at));
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const m = useResolveAutoClose();
  const start = fmtTime(item.start_at);
  const valid = /^\d{2}:\d{2}$/.test(endTime);
  const nextDay = valid && toMin(endTime) <= toMin(start);
  const minutes = valid ? toMin(endTime) - toMin(start) + (nextDay ? 1440 : 0) : null;
  const submit = () => { setError(""); m.mutate({ record_id: item.id, mode: "SET_END", end_time: endTime, reason }, { onSuccess: onDone, onError: (e) => setError(e.message) }); };

  return (
    <div className="rounded-2xl border border-warm-line bg-cream/60 p-3 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs space-y-1"><span className="text-muted-foreground">שעת יציאה בפועל</span><Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></label>
        <div className="text-xs space-y-1"><span className="text-muted-foreground">משך לאחר התיקון</span>
          <p className="h-9 flex items-center font-semibold tabular-nums" dir="ltr">{minutes != null ? fmtMinutes(minutes) : "—"}{nextDay ? " (+1)" : ""}</p>
        </div>
      </div>
      <Input placeholder="סיבת התיקון (חובה)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      <p className="text-[11px] text-muted-foreground">שעה מוקדמת משעת הכניסה ({start}) נחשבת ליום למחרת. מותר לרשום יציאה מאוחרת מהסגירה האוטומטית כשיש לכך הצדקה.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={submit} disabled={m.isPending || !valid || reason.trim().length < 2}>{m.isPending && <Loader2 className="w-4 h-4 animate-spin" />}שמירה ואישור</Button>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={m.isPending}>ביטול</Button>
      </div>
    </div>
  );
}