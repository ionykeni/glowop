import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Labelled select over a { value: label } map. Empty value shows the placeholder (no invented defaults).
export default function FieldSelect({ label, value, onChange, options, placeholder = "בחירה" }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value === "" || value == null ? undefined : String(value)} onValueChange={onChange}>
        <SelectTrigger className="rounded-xl border-warm-line bg-card"><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{Object.entries(options).map(([id, text]) => <SelectItem key={id} value={id}>{text}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}