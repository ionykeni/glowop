import { Loader2, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCorrection } from "@/hooks/useAttendance";

// Manager-only explicit כוננות designation (audited on the server). Never inferred from clock times.
export default function KonanToggle({ record }) {
  const m = useCorrection();
  const on = record.konan_duty;
  return (
    <Button size="sm" variant="outline" disabled={m.isPending}
      className={`h-8 rounded-full border-warm-line ${on ? "bg-brand-blue/10 text-brand-blue hover:bg-brand-blue/15" : "bg-card hover:bg-cream-deep"}`}
      onClick={() => m.mutate({ action: "set_konan", record_id: record.id, konan: !on })}>
      {m.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Moon className="w-3.5 h-3.5" />}
      {on ? "הסרת סימון כוננות" : "סימון ככוננות"}
    </Button>
  );
}