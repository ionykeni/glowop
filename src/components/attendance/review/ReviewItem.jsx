import { useEffect, useRef, useState } from "react";
import { CheckCheck, Clock3, PauseCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReviewDetails from "./ReviewDetails";
import ReviewConfirm from "./ReviewConfirm";
import ReviewEndForm from "./ReviewEndForm";

const pill = "h-8 rounded-full border-warm-line bg-card hover:bg-sage hover:text-sage-foreground";

export default function ReviewItem({ item, focused }) {
  const [mode, setMode] = useState(null);
  const [kept, setKept] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [focused]);
  const open = (m) => { setKept(false); setMode((cur) => (cur === m ? null : m)); };

  return (
    <div ref={ref} className={`px-5 py-4 space-y-3 transition-colors ${focused ? "bg-sage/50" : "hover:bg-cream/50"}`}>
      <ReviewDetails item={item} />
      {item.has_open_request && <p className="text-xs text-muted-foreground">לעובד יש גם בקשת תיקון ממתינה למשמרת זו (בבקשות עובדים).</p>}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" className={pill} onClick={() => open("confirm")}><CheckCheck className="w-3.5 h-3.5" />אישור 13 שעות</Button>
        <Button size="sm" variant="outline" className={pill} onClick={() => open("end")}><Clock3 className="w-3.5 h-3.5" />תיקון שעת יציאה</Button>
        <Button size="sm" variant="ghost" className="h-8 rounded-full text-muted-foreground hover:bg-cream-deep" onClick={() => { setMode(null); setKept(true); }}>
          <PauseCircle className="w-3.5 h-3.5" />השארת ממתין
        </Button>
      </div>
      {kept && <p className="text-xs text-amber-700">המשמרת נשארת ממתינה ואינה נספרת בשעות המאומתות עד להחלטה.</p>}
      {mode === "confirm" && <ReviewConfirm item={item} onDone={() => setMode(null)} />}
      {mode === "end" && <ReviewEndForm item={item} onDone={() => setMode(null)} />}
    </div>
  );
}