import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityBlockScope } from './activityBlockScope.js';
import { checkActivitySpaceConflict } from './activitySpaceAvailability.js';
import { evaluateStationSpace } from './activityDayPlanning.js';
import { buildSpaceCalendar } from './spaceCalendarModel.js';

const date = '2026-11-29';
const query = { spaceId: 'space', date, startTime: '10:00', endTime: '11:00' };
const space = { id: 'space', name: 'Space', working_status: 'WORKING', is_bookable: true, mechina_requests_enabled: false };
const common = { activity_space_id: space.id, start_date: date, end_date: date, start_time: '09:00', end_time: '12:00', reason_type: 'TEMPORARILY_CLOSED', status: 'ACTIVE' };
const legacy = { ...common, id: 'legacy', reason_notes: 'הושבת ממסך בקשות מרחבים' };
const scoped = { ...common, id: 'scoped', scope: 'MECHINA_ONLY' };
const global = { ...common, id: 'global', reason_notes: 'Electrical work' };
const booking = { id: 'booking', activity_space_id: space.id, date, start_time: '10:30', end_time: '11:30', status: 'ACTIVE' };
const list = rows => ({ filter: async () => rows });
const fixture = ({ blocks = [], group = [], standalone = [], assignments = [], requests = [], place = space } = {}) => ({ asServiceRole: { entities: {
  ActivitySpace: { get: async () => place }, ActivitySpaceBlock: list(blocks), GroupScheduleItem: list(group), StandaloneActivityReservation: list(standalone), StandaloneActivitySpaceAssignment: list(assignments),
  MechinaGroupAssignment: { filter: async ({ group_id }) => group_id.$in.includes('mechina') ? [{ group_id: 'mechina' }] : [] },
  CommonSpaceBookingRequest: list(requests),
} } });

test('existing and new dated Mechina closures affect Mechina only, including activities of assigned groups', async () => {
  for (const block of [legacy, scoped, { ...scoped, is_open_ended: true, end_date: null, end_time: null }]) {
    const client = fixture({ blocks: [block] });
    assert.equal(await checkActivitySpaceConflict(client, query), null);
    assert.equal(await checkActivitySpaceConflict(client, { ...query, groupIds: ['general'] }), null);
    assert.equal((await checkActivitySpaceConflict(client, { ...query, isMechina: true })).conflicting_source_id, block.id);
    assert.equal((await checkActivitySpaceConflict(client, { ...query, groupIds: ['general', 'mechina'] })).conflicting_source_id, block.id);
    const linked = fixture({ blocks: [block], requests: [{ approved_schedule_item_id: 'linked' }] });
    assert.equal((await checkActivitySpaceConflict(linked, { ...query, excludeGroupItemId: 'linked' })).conflicting_source_id, block.id);
  }
});

test('intentional global closures, maintenance closures, and unavailable spaces are preserved', async () => {
  for (const block of [global, { ...legacy, scope: 'GLOBAL' }, { ...legacy, created_from_maintenance_issue_id: 'issue' }, { ...legacy, reason_notes: `${legacy.reason_notes} - other` }]) {
    assert.equal(activityBlockScope(block), 'GLOBAL');
    for (const isMechina of [false, true]) assert.equal((await checkActivitySpaceConflict(fixture({ blocks: [scoped, block] }), { ...query, isMechina })).conflicting_source_id, block.id);
  }
  for (const place of [{ ...space, is_bookable: false }, { ...space, working_status: 'MAINTENANCE' }]) {
    for (const isMechina of [false, true]) assert.equal((await checkActivitySpaceConflict(fixture({ place }), { ...query, isMechina })).error, 'SPACE_UNAVAILABLE');
  }
});

test('confirmed group and standalone reservations still conflict for both audiences; adjacent reservations do not', async () => {
  const standalone = { ...booking, id: 'standalone', event_date: date };
  for (const isMechina of [false, true]) {
    assert.equal((await checkActivitySpaceConflict(fixture({ group: [booking] }), { ...query, isMechina })).conflicting_source_type, 'GROUP_SCHEDULE_ITEM');
    assert.equal((await checkActivitySpaceConflict(fixture({ standalone: [standalone], assignments: [{ reservation_id: standalone.id }] }), { ...query, isMechina })).conflicting_source_type, 'STANDALONE_ACTIVITY');
    assert.equal(await checkActivitySpaceConflict(fixture({ group: [booking] }), { ...query, endTime: '10:30', isMechina }), null);
  }
  assert.equal((await checkActivitySpaceConflict(fixture({ blocks: [scoped], group: [booking] }), query)).conflicting_source_id, booking.id);
});

test('activity planner and general calendar use the same scoped policy', () => {
  const ctx = { date, blocks: [legacy], spacesById: { space }, groupItems: [], standalone: [], pendingRequests: [], stations: [], mechinaGroups: new Set(['mechina']) };
  const station = { space_id: space.id, start_time: '10:00', end_time: '11:00' };
  assert.deepEqual(evaluateStationSpace({ ...station, groups: [{ group_id: 'general' }] }, ctx), []);
  assert.equal(evaluateStationSpace({ ...station, groups: [{ group_id: 'mechina' }] }, ctx)[0].code, 'SPACE_BLOCK');
  assert.deepEqual(buildSpaceCalendar({ start: date, end: date, spaces: [space], blocks: [legacy, global, scoped] }).blocks.map(b => b.id), [global.id]);
});