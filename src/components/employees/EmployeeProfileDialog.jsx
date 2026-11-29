import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GeneralDetailsTab from "./GeneralDetailsTab";
import ConditionsTab from "./ConditionsTab";
import HistoryTab from "./HistoryTab";

export default function EmployeeProfileDialog({ worker, onClose, onEdit }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto rounded-3xl border-warm-line bg-card" dir="rtl">
        <DialogHeader><DialogTitle className="text-start text-xl">{worker.full_name}</DialogTitle></DialogHeader>
        <Tabs defaultValue="general" dir="rtl">
          <TabsList className="mb-4 grid w-full grid-cols-3 rounded-full bg-cream-deep/70">
            <TabsTrigger value="general" className="rounded-full">פרטים כלליים</TabsTrigger>
            <TabsTrigger value="conditions" className="rounded-full">תנאי העסקה ושכר</TabsTrigger>
            <TabsTrigger value="history" className="rounded-full">היסטוריית שינויים</TabsTrigger>
          </TabsList>
          <TabsContent value="general"><GeneralDetailsTab worker={worker} onEdit={onEdit} /></TabsContent>
          <TabsContent value="conditions"><ConditionsTab worker={worker} /></TabsContent>
          <TabsContent value="history"><HistoryTab worker={worker} /></TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}