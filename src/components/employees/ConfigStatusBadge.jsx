import { CONFIG_STATUS_LABELS } from "@/lib/employmentLabels";

const TONE = {
  COMPLETE: "bg-sage text-sage-foreground",
  REQUIRES_REVIEW: "bg-amber-50 text-amber-800 border border-amber-200",
  UPCOMING: "bg-blue-50 text-blue-800",
  PARTIAL: "bg-amber-50 text-amber-800 border border-amber-200",
  MISSING: "bg-cream-deep text-muted-foreground",
};

export default function ConfigStatusBadge({ status }) {
  const key = status || "MISSING";
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[key]}`}>{CONFIG_STATUS_LABELS[key]}</span>;
}