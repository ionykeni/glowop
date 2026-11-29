import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WORKER_TEAMS } from "@/lib/workScheduleConfig";

export default function EmployeeFilters({ filters, onChange }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value });
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
      <div className="relative">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={filters.q} onChange={(e) => set("q")(e.target.value)} placeholder="חיפוש לפי שם" aria-label="חיפוש עובד" className="rounded-full border-warm-line bg-card pr-9" />
      </div>
      <Select value={filters.team} onValueChange={set("team")}>
        <SelectTrigger className="w-full rounded-full border-warm-line bg-card sm:w-40" aria-label="סינון לפי צוות"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="ALL">כל הצוותים</SelectItem>{WORKER_TEAMS.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent>
      </Select>
      <Select value={filters.status} onValueChange={set("status")}>
        <SelectTrigger className="w-full rounded-full border-warm-line bg-card sm:w-36" aria-label="סינון לפי סטטוס"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="ACTIVE">פעילים</SelectItem><SelectItem value="INACTIVE">לא פעילים</SelectItem><SelectItem value="ALL">כולם</SelectItem></SelectContent>
      </Select>
    </div>
  );
}