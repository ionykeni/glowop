import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useResolveAutoClose } from "@/hooks/useAttendance";
import { fmtTime } from "@/lib/attendanceFormat";

export default function ReviewConfirm({ item, onDone }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const m = useResolveAutoClose();
  const submit = () => { setError(""); m.mutate({ record_id: item.id, mode: "CONFIRM_13H", reason }, { onSuccess: onDone, onError: (e) => setError(e.message) }); };
  return (
    <div className="rounded-2xl border border-warm-line bg-cream/60 p-3 space-y-2">
      <p className="text-sm">לאשר שהעובד/ת עבד/ה בפועל את כל 13 השעות (<span dir="ltr">{fmtTime(item.start_at)}–{fmtTime(item.end_at)}</span>)?</p>
      <Input placeholder="הערה (לא חובה)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={submit} disabled={m.isPending}>{m.isPending && <Loader2 className="w-4 h-4 animate-spin" />}אישור סופי</Button>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={m.isPending}>ביטול</Button>
      </div>
    </div>
  );
}