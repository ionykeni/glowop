import { isPersonalAttendanceOnly } from './attendanceIdentity.js';
import { resolveCaller } from './workforceAuth.js';
import { isDate, isTime } from './workScheduleReport.js';

const ROLES = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'HOUSEKEEPING_MANAGER'];
const FIELDS = ['date', 'shift_type', 'label', 'workers_count', 'start_time', 'end_time', 'minutes_per_worker', 'total_worker_minutes', 'notes', 'status'];
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function serveCleaningHours(base44, req) {
  const caller = await resolveCaller(base44);
  if (caller.error) return caller.error;
  if (!ROLES.includes(caller.role) || isPersonalAttendanceOnly(caller.authUser, caller.internalUser)) return reply({ error: 'אין הרשאה לנתוני שעות הניקיון' }, 403);
  const { action, id, shift } = await req.json().catch(() => ({}));
  const rows = base44.asServiceRole.entities.CleaningWorkShift;
  if (action === 'list') return reply({ shifts: await rows.list('-date', 500) });
  if (!['create', 'update'].includes(action) || !shift || typeof shift !== 'object' || Array.isArray(shift)) return reply({ error: 'פעולת משמרת לא תקינה' }, 400);
  const data = Object.fromEntries(FIELDS.filter(field => Object.hasOwn(shift, field)).map(field => [field, shift[field]]));
  if ((Object.hasOwn(data, 'date') && !isDate(data.date)) || (Object.hasOwn(data, 'start_time') && !isTime(data.start_time)) ||
      (data.end_time && !isTime(data.end_time)) || (Object.hasOwn(data, 'workers_count') && (!Number.isInteger(data.workers_count) || data.workers_count < 1 || data.workers_count > 15))) return reply({ error: 'פרטי משמרת לא תקינים' }, 400);
  if (action === 'create') {
    if (!data.date || !data.start_time || !data.workers_count || !data.shift_type || !data.status) return reply({ error: 'חסרים פרטי משמרת' }, 400);
    return reply({ shift: await rows.create({ ...data, created_by: caller.email }) });
  }
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id) || !Object.keys(data).length) return reply({ error: 'עדכון משמרת לא תקין' }, 400);
  const saved = await rows.update(id, data).catch(e => e?.status === 404 ? null : Promise.reject(e));
  return saved ? reply({ shift: saved }) : reply({ error: 'המשמרת לא נמצאה' }, 404);
}