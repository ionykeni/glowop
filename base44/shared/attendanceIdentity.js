// Account-specific attendance restriction; not a change to either administrator role.
const APP_USER_ID = '6a12c69c2cea4fd6f4d2c155';
const INTERNAL_USER_ID = '6a12c080236677c9b214abc4';
const EMAIL = 'vered@keren-hador.com';

export function isPersonalAttendanceOnly(user, internalUser) {
  return user?.id === APP_USER_ID || internalUser?.id === INTERNAL_USER_ID
    || String(user?.email || '').trim().toLowerCase() === EMAIL;
}

export const canRunAttendanceJobs = (user) => user?.role === 'admin' && !isPersonalAttendanceOnly(user);