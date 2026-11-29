import { ChevronLeft } from "lucide-react";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";
import { COMPENSATION_LABELS } from "@/lib/employmentLabels";
import ConfigStatusBadge from "./ConfigStatusBadge";

const teamLabel = (id) => WORKER_TEAMS.find((t) => t.id === id)?.label || "אחר";

export default function EmployeeTable({ workers, summaries, onOpen }) {
  if (!workers.length) return <p className="att-card p-8 text-center text-sm text-muted-foreground">לא נמצאו עובדים</p>;
  return (
    <div className="att-card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-cream-deep/50 text-xs text-muted-foreground">
          <tr>{["שם העובד", "צוות", "סטטוס", "סוג שכר", "תנאי העסקה", ""].map((h, i) => <th key={i} scope="col" className={`px-4 py-3 text-start font-medium ${i === 1 || i === 2 ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="att-divide">
          {workers.map((w) => {
            const s = summaries.get(w.id);
            return (
              <tr key={w.id} onClick={() => onOpen(w.id)} className="cursor-pointer transition-colors hover:bg-cream/70">
                <td className="px-4 py-3 font-semibold">{w.full_name}</td>
                <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">{teamLabel(w.default_team)}</td>
                <td className="hidden px-4 py-3 sm:table-cell">{w.is_active !== false ? <span className="text-sage-foreground">פעיל</span> : <span className="text-muted-foreground">לא פעיל</span>}</td>
                <td className="px-4 py-3">{s?.compensation_type ? COMPENSATION_LABELS[s.compensation_type] : "—"}</td>
                <td className="px-4 py-3"><ConfigStatusBadge status={s?.config_status} /></td>
                <td className="px-3 py-3 text-end"><button type="button" aria-label={`פתיחת ${w.full_name}`} className="rounded-full p-1 text-muted-foreground hover:bg-sage hover:text-sage-foreground"><ChevronLeft className="h-4 w-4" /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}