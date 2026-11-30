import { useState } from "react";
import { Moon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEmploymentMutation } from "@/hooks/useEmployment";

const dd = (date) => date.split("-").reverse().join("/");

// Published-schedule Konan duties of one worker. Authorized payroll users can mark a duty "not performed"
// (with a reason, audited) or restore it. The schedule itself is never changed.
export default function KonanDutiesPanel({ worker }) {
  const mutation = useEmploymentMutation();
  const [editing, setEditing] = useState(null), [reason, setReason] = useState("");
  const duties = worker?.konan_duties || [];
  if (!duties.length) return null;
  const submit = (d) => mutation.mutate({ action: "konan_exception", op: d.excluded ? "restore" : "exclude", shift_id: d.shift_id, reason, request_key: crypto.randomUUID() },
    { onSuccess: () => { setEditing(null); setReason(""); } });
  return (
    <div className="att-card space-y-2 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Moon className="h-4 w-4" />כוננויות לפי סידור העבודה שפורסם ({duties.filter((d) => !d.excluded).length})</p>
      <ul className="divide-y divide-warm-line/60 text-sm">
        {duties.map((d) => (
          <li key={d.shift_id} className="space-y-2 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={d.excluded ? "text-muted-foreground line-through" : ""}>{dd(d.date)}</span>
              {d.excluded && <span className="text-xs text-amber-800">לא בוצעה: {d.reason}{d.excluded_by ? ` · ${d.excluded_by}` : ""}</span>}
              <Button size="sm" variant="outline" className="h-7 rounded-full border-warm-line" onClick={() => { setEditing(editing === d.shift_id ? null : d.shift_id); setReason(""); }}>
                {d.excluded ? "החזרה לחישוב" : "סימון שלא בוצעה"}
              </Button>
            </div>
            {editing === d.shift_id && (
              <div className="flex gap-2">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="סיבה (חובה)" className="h-8" />
                <Button size="sm" className="h-8" disabled={reason.trim().length < 3 || mutation.isPending} onClick={() => submit(d)}>
                  {mutation.isPending && <Loader2 className="animate-spin" />}שמירה
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {mutation.isError && <p role="alert" className="text-xs text-destructive">{mutation.error.message}</p>}
    </div>
  );
}