import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, Lock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { invokeWorkforce } from "@/lib/workforceApi";
import { useEmploymentAccess, useEmploymentSummary, useWorkerProfiles } from "@/hooks/useEmployment";
import EmployeeFilters from "@/components/employees/EmployeeFilters";
import EmployeeTable from "@/components/employees/EmployeeTable";
import EmployeeProfileDialog from "@/components/employees/EmployeeProfileDialog";
import WorkerFormDialog from "@/components/work-schedule/WorkerFormDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PayrollPrep from "@/components/employees/payroll/PayrollPrep";

const Spinner = () => <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

export default function EmployeeManagement() {
  const access = useEmploymentAccess();
  const allowed = access.data?.allowed === true;
  const workers = useWorkerProfiles(allowed);
  const summary = useEmploymentSummary(allowed);
  const qc = useQueryClient();
  const [filters, setFilters] = useState({ q: "", team: "ALL", status: "ACTIVE" });
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { worker } for edit, {} for create

  const save = async (data) => {
    await invokeWorkforce("manageWorkerProfiles", { action: "save", worker_id: form.worker?.id, worker: data });
    await Promise.all([qc.invalidateQueries({ queryKey: ["workerManagement"] }), qc.invalidateQueries({ queryKey: ["workerProfiles"] })]);
    setForm(null);
  };
  const summaries = new Map((summary.data?.summaries || []).map((s) => [s.worker_profile_id, s]));
  const q = filters.q.trim().toLowerCase();
  const list = (workers.data || []).filter((w) => (!q || w.full_name.toLowerCase().includes(q))
    && (filters.team === "ALL" || (w.default_team || "OTHER") === filters.team)
    && (filters.status === "ALL" || (filters.status === "ACTIVE") === (w.is_active !== false)));
  const open = workers.data?.find((w) => w.id === openId);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-cream" dir="rtl">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-8">
        <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronRight className="h-4 w-4" />ניהול מערכת</Link>
        {access.isPending ? <Spinner /> : !allowed ? (
          <div className="att-card space-y-2 p-8 text-center"><Lock className="mx-auto h-8 w-8 text-muted-foreground" /><p className="font-semibold">אין הרשאה לניהול עובדים ותנאי שכר</p><p className="text-sm text-muted-foreground">האזור זמין למנהלים מורשים בלבד.</p></div>
        ) : <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h1 className="text-2xl">ניהול עובדים</h1><p className="mt-1 text-sm text-muted-foreground">פרטי עובדים, תנאי העסקה ושכר בסיס לפי תקופות תוקף</p></div>
            <Button className="rounded-full" onClick={() => setForm({})}><Plus />עובד חדש</Button>
          </div>
          <Tabs defaultValue="employees" dir="rtl" className="space-y-4">
            <TabsList className="rounded-full bg-cream-deep/70">
              <TabsTrigger value="employees" className="rounded-full">עובדים</TabsTrigger>
              <TabsTrigger value="payroll" className="rounded-full">הכנת שכר</TabsTrigger>
            </TabsList>
            <TabsContent value="employees" className="space-y-5">
              <EmployeeFilters filters={filters} onChange={setFilters} />
              {workers.isError && <p role="alert" className="text-sm text-destructive">{workers.error.message}</p>}
              {summary.isError && <p role="alert" className="text-sm text-destructive">{summary.error.message}</p>}
              {workers.isPending ? <Spinner /> : <EmployeeTable workers={list} summaries={summaries} onOpen={setOpenId} />}
            </TabsContent>
            <TabsContent value="payroll">
              <PayrollPrep workers={[...(workers.data || [])].sort((a, b) => a.full_name.localeCompare(b.full_name, "he"))} />
            </TabsContent>
          </Tabs>
        </>}
      </div>
      {open && !form && <EmployeeProfileDialog worker={open} onClose={() => setOpenId(null)} onEdit={() => setForm({ worker: open })} />}
      {form && <WorkerFormDialog worker={form.worker} onSave={save} onClose={() => setForm(null)} />}
    </div>
  );
}