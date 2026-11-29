import { activityBlockScope, assignedMechinaGroups, GLOBAL_BLOCK } from './activityBlockScope.js';

export const ACTIVITY_BUFFER_MINUTES = 0;

export function timeToMinutes(value) {
  const [hours, minutes] = String(value || '').split(':').map(Number);
  return hours * 60 + minutes;
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

function localDateTimeToMinutes(date, time) {
  const [year, month, day] = String(date).split('-').map(Number);
  const [hour, minute] = String(time).split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour, minute) / 60000;
}

function blockOverlaps(block, date, startTime, endTime) {
  const start = localDateTimeToMinutes(date, startTime);
  const end = localDateTimeToMinutes(date, endTime);
  const blockStart = localDateTimeToMinutes(block.start_date, block.start_time);
  if (block.is_open_ended) return end > blockStart;
  const blockEnd = localDateTimeToMinutes(block.end_date, block.end_time);
  return start < blockEnd && blockStart < end;
}

export async function checkActivitySpaceConflict(base44, input) {
  const { spaceId, date, startTime, endTime, excludeGroupItemId, excludeSharedActivityId, excludeStandaloneReservationId, isMechina = false, groupIds = [] } = input;
  let space = null;
  try { space = await base44.asServiceRole.entities.ActivitySpace.get(spaceId); } catch { /* handled below */ }
  if (!space || space.is_bookable === false || (space.working_status && space.working_status !== 'WORKING')) {
    return { error: 'SPACE_UNAVAILABLE', space_id: spaceId, space_name: space?.name || '', message: 'המרחב שנבחר אינו פעיל או אינו זמין להזמנה' };
  }

  const [blocks, rawGroupItems, standaloneReservations, assignments] = await Promise.all([
    base44.asServiceRole.entities.ActivitySpaceBlock.filter({ activity_space_id: spaceId, status: 'ACTIVE' }),
    base44.asServiceRole.entities.GroupScheduleItem.filter({ activity_space_id: spaceId, date, status: 'ACTIVE' }),
    base44.asServiceRole.entities.StandaloneActivityReservation.filter({ event_date: date, status: 'ACTIVE' }),
    base44.asServiceRole.entities.StandaloneActivitySpaceAssignment.filter({ activity_space_id: spaceId }),
  ]);

  const overlappingBlocks = blocks.filter(item => blockOverlaps(item, date, startTime, endTime));
  let block = overlappingBlocks.find(item => activityBlockScope(item) === GLOBAL_BLOCK);
  if (!block && overlappingBlocks.length) {
    const db = base44.asServiceRole.entities;
    const isMechinaBooking = isMechina || (await assignedMechinaGroups(db, groupIds)).size > 0
      || (excludeGroupItemId && (await db.CommonSpaceBookingRequest.filter({ approved_schedule_item_id: excludeGroupItemId }, 'created_date', 1)).length > 0);
    if (isMechinaBooking) block = overlappingBlocks[0];
  }
  if (block) return { error: 'SPACE_CONFLICT', space_id: spaceId, space_name: space.name, conflicting_source_type: 'ACTIVITY_SPACE_BLOCK', conflicting_source_id: block.id, conflicting_title: block.reason_notes || 'חסימת מרחב', start_time: block.start_time, end_time: block.is_open_ended ? null : block.end_time, message: 'המרחב כבר תפוס בשעה שנבחרה', ...(isMechina ? { block: { space_name: space.name, reason_type: block.reason_type, start_date: block.start_date, end_date: block.end_date, start_time: block.start_time, end_time: block.end_time, is_open_ended: !!block.is_open_ended, notes: block.reason_notes || '' } } : {}) };

  const groupConflict = rawGroupItems.find((item) => {
    if (excludeGroupItemId && item.id === excludeGroupItemId) return false;
    if (excludeSharedActivityId && item.shared_activity_id === excludeSharedActivityId) return false;
    return overlaps(timeToMinutes(startTime), timeToMinutes(endTime), timeToMinutes(item.start_time), timeToMinutes(item.end_time));
  });
  if (groupConflict) return { error: 'SPACE_CONFLICT', space_id: spaceId, space_name: space.name, conflicting_source_type: 'GROUP_SCHEDULE_ITEM', conflicting_source_id: groupConflict.id, conflicting_title: groupConflict.activity_name, start_time: groupConflict.start_time, end_time: groupConflict.end_time, message: 'המרחב כבר תפוס בשעה שנבחרה' };

  const assignmentReservationIds = new Set(assignments.map((item) => item.reservation_id));
  const standaloneConflict = standaloneReservations.find((item) =>
    assignmentReservationIds.has(item.id) && item.id !== excludeStandaloneReservationId &&
    overlaps(timeToMinutes(startTime), timeToMinutes(endTime), timeToMinutes(item.start_time), timeToMinutes(item.end_time))
  );
  if (standaloneConflict) return { error: 'SPACE_CONFLICT', space_id: spaceId, space_name: space.name, conflicting_source_type: 'STANDALONE_ACTIVITY', conflicting_source_id: standaloneConflict.id, conflicting_title: standaloneConflict.title, start_time: standaloneConflict.start_time, end_time: standaloneConflict.end_time, message: 'המרחב כבר תפוס בשעה שנבחרה' };
  return null;
}