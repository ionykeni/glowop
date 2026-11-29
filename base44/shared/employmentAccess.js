// Account-specific allowlist for salary / employment administration.
// Role alone never grants access: the server-resolved active InternalUser id AND the authenticated email
// must both match an approved account, and the caller must hold an administrative role.
import { isPersonalAttendanceOnly } from './attendanceIdentity.js';
import { normalizeEmail } from './workforcePolicy.js';

export const EMPLOYMENT_MANAGERS = Object.freeze([
  { internalUserId: '6a12ad33ef6cf92434c45508', email: 'hospitality@glow-glamping.com' }, // Ionathan
  { internalUserId: '6a12c0370fb2fd692767178d', email: 'shahaf@glow-glamping.com' }, // Shahaf
]);
const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];

export function canManageEmployment(caller) {
  if (!caller?.internalUser || !ADMIN_ROLES.includes(caller.role) || caller.internalUser.active === false) return false;
  if (isPersonalAttendanceOnly(caller.authUser, caller.internalUser)) return false;
  const email = normalizeEmail(caller.email);
  return EMPLOYMENT_MANAGERS.some((m) => m.internalUserId === caller.internalUser.id && m.email === email
    && normalizeEmail(caller.internalUser.email) === email);
}