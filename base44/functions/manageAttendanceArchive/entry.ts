import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveAttendanceCaller } from '../../shared/attendanceAuth.js';
import { pmJson as json, pmError } from '../../shared/preventiveMaintenanceAuth.js';
import { previewArchive, applyArchive, restoreArchive, listArchives } from '../../shared/attendanceArchive.js';

// Controlled attendance reset: preview / apply an archive of EXPLICIT record ids, list batches, restore a batch.
// Authorized attendance managers only (server-side; restricted accounts excluded).
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await resolveAttendanceCaller(base44, req);
    if (caller.error) return caller.error;
    if (!caller.access.isManager) return json({ error: 'זמין למנהלי נוכחות בלבד' }, 403);
    const body = await req.json().catch(() => ({}));
    const db = base44.asServiceRole.entities;
    let out;
    if (body.action === 'preview') out = await previewArchive(db, body);
    else if (body.action === 'apply') out = await applyArchive(db, caller, body);
    else if (body.action === 'restore') out = await restoreArchive(db, caller, body);
    else if (body.action === 'list') out = await listArchives(db);
    else return json({ error: 'פעולה לא מוכרת' }, 400);
    if (out?.busy) return json({ error: 'פעולה אחרת מתבצעת כעת — נסה שוב בעוד רגע', retryable: true }, 409);
    return out?.error ? json(out, out.status || 400) : json(out);
  } catch (error) {
    return pmError('manageAttendanceArchive', error, 'שגיאה פנימית — בדקו את רשימת הארכובים לפני ניסיון חוזר');
  }
}