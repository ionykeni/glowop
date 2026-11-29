export const MECHINA_ONLY = 'MECHINA_ONLY';
export const GLOBAL_BLOCK = 'GLOBAL';

export function activityBlockScope(block) {
  if (block?.scope === MECHINA_ONLY || block?.scope === GLOBAL_BLOCK) return block.scope;
  // Exact marker written by the old Mechina request screen. Do not reinterpret maintenance closures or free-text matches.
  return block?.reason_type === 'TEMPORARILY_CLOSED' && !block.created_from_maintenance_issue_id
    && block.reason_notes === 'הושבת ממסך בקשות מרחבים' ? MECHINA_ONLY : GLOBAL_BLOCK;
}

export const blockAppliesToAudience = (block, isMechina = false) => isMechina || activityBlockScope(block) === GLOBAL_BLOCK;

export async function assignedMechinaGroups(db, ids) {
  const groupIds = [...new Set(ids.filter(Boolean))];
  if (!groupIds.length) return new Set();
  const rows = await db.MechinaGroupAssignment.filter({ group_id: { $in: groupIds }, is_active: true });
  return new Set(rows.map(row => row.group_id));
}