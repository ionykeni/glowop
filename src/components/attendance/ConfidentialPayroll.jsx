import { useEmploymentAccess, useWorkerProfiles } from "@/hooks/useEmployment";
import PayrollPrep from "@/components/employees/payroll/PayrollPrep";

// Salary preparation inside שעות, rendered only for the payroll allowlist (the server enforces the same check).
export default function ConfidentialPayroll() {
  const access = useEmploymentAccess();
  const allowed = !!access.data?.allowed;
  const workers = useWorkerProfiles(allowed);
  if (!allowed) return null;
  return <PayrollPrep workers={[...(workers.data || [])].sort((a, b) => a.full_name.localeCompare(b.full_name, "he"))} />;
}