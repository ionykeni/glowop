import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { invokeWorkforce } from "@/lib/workforceApi";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";

export default function GeneralDetailsTab({ worker, onEdit }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => invokeWorkforce("manageWorkerProfiles", { action: "toggle", worker_id: worker.id, is_active: worker.is_active === false }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["workerManagement"] }), qc.invalidateQueries({ queryKey: ["workerProfiles"] })]),
  });
  const items = [
    ["צוות", WORKER_TEAMS.find((t) => t.id === worker.default_team)?.label || "אחר"],
    ["סטטוס", worker.is_active !== false ? "פעיל" : "לא פעיל"],
    ["טלפון", worker.phone || "—"],
    ["אימייל", worker.email || worker.internal_user_email || "—"],
    ["גישה למערכת", worker.internal_user_id ? `מקושר למשתמש ${worker.linked_user?.name || worker.internal_user_email || ""}` : "ללא גישה למערכת"],
    ["הערות", worker.notes || "—"],
  ];
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {items.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium break-words">{v}</dd></div>)}
      </dl>
      <p className="text-xs text-muted-foreground">פרופיל עובד אינו מעניק גישה לאפליקציה. קישור למשתמש מערכת קיים נעשה דרך עריכת הפרטים.</p>
      {toggle.error && <p role="alert" className="text-sm text-destructive">{toggle.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="rounded-full border-warm-line" onClick={onEdit}><Pencil />עריכת פרטים</Button>
        <Button type="button" variant="outline" className="rounded-full border-warm-line" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
          <Power />{worker.is_active !== false ? "השבתת עובד" : "הפעלה מחדש"}
        </Button>
      </div>
    </div>
  );
}