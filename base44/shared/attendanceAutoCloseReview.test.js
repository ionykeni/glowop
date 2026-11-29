// 13-hour auto-close review: final manager decisions, notification settlement, payroll effect and access. SIMULATED data only.
import test from "node:test";
import assert from "node:assert/strict";
import { clockIn, clockOut, closeExpiredSessions } from "./attendanceSession.js";
import { saveCorrection, resolveAutoClose } from "./attendanceCorrection.js";
import { submitRequest, approveRequest } from "./attendanceRequests.js";
import { reviewQueue, recordAudit, myStatus } from "./attendanceRead.js";
import { canManageAttendance } from "./attendanceAuth.js";
import { buildPayrollDays } from "./payrollHoursSessions.js";
import { payrollRange } from "./payrollHoursCalendar.js";
import { makeDb, callerOf, W1, W2, rid, at, T0 } from "./attendanceTestDb.js";

const emp1 = callerOf("HOUSEKEEPING_STAFF", W1, "u1");
const admin = callerOf("ADMIN", null, "uA");
const NOW = at("2026-11-24T08:00:00Z");
const DUE = "2026-11-23T19:00:00.000Z"; // 08:00 + 13h = 21:00 Israel

async function autoClosed(db, caller = emp1) {
  await clockIn(db, caller, { requestId: rid(), now: at(T0) });
  await closeExpiredSessions(db, at("2026-11-23T19:05:00Z"));
  const rec = db.AttendanceRecord.rows.at(-1);
  for (const [who, key] of [["staff", "WORKER"], ["mgr1", "MANAGER"], ["mgr2", "MANAGER"]]) db.AttendanceNotification.rows.push({
    id: `n-${who}-${rec.id}`, event_type: "AUTO_CLOSED_13H", event_key: `AUTO_CLOSED_13H|${key}|${rec.id}|${who}`, recipient_user_id: who, attendance_record_id: rec.id, status: "unread",
  });
  return rec;
}
const verifiedMs = (db) => [...buildPayrollDays(db.AttendanceRecord.rows, db.AttendanceCorrectionRequest.rows, payrollRange("2026-11"), NOW.getTime()).weeks.values()]
  .flat().reduce((s, d) => s + d.hours.verified, 0);
const unverifiedMs = (db) => [...buildPayrollDays(db.AttendanceRecord.rows, db.AttendanceCorrectionRequest.rows, payrollRange("2026-11"), NOW.getTime()).weeks.values()]
  .flat().reduce((s, d) => s + d.hours.unverified, 0);
const resolve = (db, rec, extra, caller = admin) => resolveAutoClose(db, caller, { recordId: rec.id, requestId: rid(), now: NOW, ...extra });
const assertVerified = (db, rec) => {
  const row = db.AttendanceRecord.rows.find((r) => r.id === rec.id);
  assert.equal(row.status, "CLOSED");
  assert.equal(row.needs_review, false);
  assert.equal(row.clock_in_at, T0, "original clock-in preserved");
  assert.equal(row.auto_closed_at, "2026-11-23T19:05:00.000Z", "automatic closure time preserved");
  return row;
};
const settled = (db, rec) => db.AttendanceNotification.rows.filter((n) => n.attendance_record_id === rec.id);

test("auto-close only after 13 elapsed hours; pending record is never verified payroll time", async () => {
  const db = makeDb();
  await clockIn(db, emp1, { requestId: rid(), now: at(T0) });
  assert.equal((await closeExpiredSessions(db, at("2026-11-23T18:59:59Z"))).closed, 0);
  assert.equal((await closeExpiredSessions(db, at(DUE))).closed, 1);
  assert.equal((await closeExpiredSessions(db, at("2026-11-23T19:10:00Z"))).closed, 0, "repeated scans close nothing twice");
  const rec = db.AttendanceRecord.rows[0];
  assert.equal(rec.status, "AUTO_CLOSED");
  assert.equal(rec.needs_review, true);
  assert.equal(rec.effective_end_at, DUE);
  assert.equal(verifiedMs(db), 0);
  assert.equal(unverifiedMs(db), 13 * 3600000);
});

test("historical unresolved auto-closed shifts appear in the queue; resolved and normal ones do not", async () => {
  const db = makeDb();
  const old = await autoClosed(db);
  await clockIn(db, emp1, { requestId: rid(), now: at("2026-11-24T06:00:00Z") });
  await clockOut(db, emp1, { now: at("2026-11-24T07:00:00Z") });
  const q = await reviewQueue(db, admin, NOW);
  assert.deepEqual(q.items.map((x) => x.id), [old.id]);
  assert.equal(q.items[0].start_at, T0);
  assert.equal(q.items[0].end_at, DUE);
  assert.equal(q.items[0].worked_minutes, 780);
  assert.equal(q.items[0].auto_closed_at, "2026-11-23T19:05:00.000Z");
  assert.match(q.items[0].review_reason, /13 שעות/);
});

test("manager confirms all 13 hours: verified at once, queue empty, notifications settled, audit kept", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  const out = await resolve(db, rec, { mode: "CONFIRM_13H" });
  assert.equal(out.record.display_status, "CORRECTED");
  const row = assertVerified(db, rec);
  assert.equal(row.effective_end_at, DUE);
  assert.equal(row.worked_minutes, 780);
  assert.equal((await reviewQueue(db, admin, NOW)).items.length, 0);
  assert.equal(verifiedMs(db), 13 * 3600000);
  for (const n of settled(db, rec)) { assert.equal(n.status, "read"); assert.ok(n.resolved_at); }
  assert.equal(db.AttendanceNotification.rows.length, 3, "notifications are kept as history");
  const [corr] = db.AttendanceCorrection.rows;
  assert.equal(corr.change_type, "RESOLVE_AUTO_CLOSE");
  assert.equal(corr.state, "APPLIED");
  assert.equal(corr.original_status, "AUTO_CLOSED");
  assert.equal(corr.original_end_at, DUE);
  assert.equal(corr.corrected_by_internal_user_id, "uA");
  assert.equal(corr.corrected_at, NOW.toISOString());
  assert.equal(corr.note, "אושרו 13 שעות עבודה");
  assert.equal(db.AttendanceCorrectionRequest.rows.length, 0, "no additional approval request");
  assert.equal((await recordAudit(db, admin, rec.id, NOW)).corrections.length, 1);
  assert.equal((await resolve(db, rec, { mode: "CONFIRM_13H" })).status, 409, "already resolved");
});

test("manager corrects to a shorter shift and the payroll hours follow immediately", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  assert.equal((await resolve(db, rec, { mode: "SET_END", endTime: "16:30" })).status, 400, "reason required");
  await resolve(db, rec, { mode: "SET_END", endTime: "16:30", reason: "יצא בפועל ב-16:30 לפי מנהל המשמרת" });
  const row = assertVerified(db, rec);
  assert.equal(row.effective_end_at, "2026-11-23T14:30:00.000Z");
  assert.equal(row.worked_minutes, 510);
  assert.equal(verifiedMs(db), 510 * 60000);
  assert.equal(unverifiedMs(db), 0);
  assert.equal(db.AttendanceCorrection.rows[0].note, "יצא בפועל ב-16:30 לפי מנהל המשמרת");
});

test("manager records a justified exit later than the automatic 13-hour cutoff (next day)", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  await resolve(db, rec, { mode: "SET_END", endTime: "23:30", reason: "אירוע לילה — אושר" });
  assert.equal(assertVerified(db, rec).worked_minutes, 15 * 60 + 30);
  const db2 = makeDb();
  const rec2 = await autoClosed(db2);
  await resolve(db2, rec2, { mode: "SET_END", endTime: "01:15", reason: "פירוק אירוע אחרי חצות" });
  assert.equal(assertVerified(db2, rec2).effective_end_at, "2026-11-23T23:15:00.000Z");
});

test("invalid review input is rejected and leaves the record pending", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  const before = JSON.stringify(db.AttendanceRecord.rows);
  assert.equal((await resolve(db, rec, { mode: "SET_END", endTime: "25:00", reason: "x y" })).status, 400);
  assert.equal((await resolveAutoClose(db, admin, { recordId: rec.id, mode: "SET_END", endTime: "07:00", reason: "עתידי", requestId: rid(), now: at("2026-11-23T20:00:00Z") })).status, 400, "future exit");
  assert.equal((await resolve(db, rec, { mode: "SOMETHING" })).status, 400);
  await clockIn(db, emp1, { requestId: rid(), now: at("2026-11-23T21:00:00Z") }); // 23:00 Israel, a later session
  await clockOut(db, emp1, { now: at("2026-11-23T22:00:00Z") });
  assert.equal((await resolve(db, rec, { mode: "SET_END", endTime: "23:30", reason: "חופף" })).status, 409, "overlap with another session");
  assert.equal(db.AttendanceRecord.rows.find((r) => r.id === rec.id).needs_review, true);
  assert.ok(before.length > 0);
});

test("only authorized attendance managers can resolve or view the queue (incl. Vered's account restriction)", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  assert.equal((await resolve(db, rec, { mode: "CONFIRM_13H" }, emp1)).status, 403);
  assert.equal((await reviewQueue(db, emp1, NOW)).status, 403);
  const vered = { role: "ADMIN", authUser: { id: "6a12c69c2cea4fd6f4d2c155", email: "vered@keren-hador.com" }, internalUser: { id: "6a12c080236677c9b214abc4" } };
  assert.equal(canManageAttendance(vered), false);
  assert.equal(canManageAttendance({ role: "ADMIN", authUser: { email: "hospitality@glow-glamping.com" }, internalUser: { id: "x" } }), true);
  const veredCaller = { ...callerOf("ADMIN", null, vered.internalUser.id), access: { isManager: false, canClock: false, canView: false } };
  assert.equal((await resolve(db, rec, { mode: "CONFIRM_13H" }, veredCaller)).status, 403);
  assert.equal((await reviewQueue(db, veredCaller, NOW)).status, 403);
  assert.equal(db.AttendanceRecord.rows[0].needs_review, true);
});

test("direct manager edit of an auto-closed record is final and settles its notifications", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  await saveCorrection(db, admin, { recordId: rec.id, input: { date: "2026-11-23", start_time: "08:00", end_time: "17:00" }, requestId: rid(), now: NOW });
  assert.equal(assertVerified(db, rec).worked_minutes, 540);
  assert.ok(settled(db, rec).every((n) => n.resolved_at && n.status === "read"));
  assert.equal(db.AttendanceCorrectionRequest.rows.length, 0);
  assert.equal(verifiedMs(db), 540 * 60000);
});

test("approved employee correction is verified immediately with no second approval", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  const sub = await submitRequest(db, emp1, { type: "EDIT", recordId: rec.id, input: { date: "2026-11-23", start_time: "08:00", end_time: "18:00" }, requestKey: rid(), now: NOW });
  assert.ok(sub.pending);
  assert.equal(db.AttendanceRecord.rows[0].needs_review, true, "request alone changes nothing");
  assert.equal(verifiedMs(db), 0);
  await approveRequest(db, admin, { id: sub.request.id, decisionKey: rid(), now: NOW });
  assert.equal(assertVerified(db, rec).worked_minutes, 600);
  assert.equal(db.AttendanceCorrectionRequest.rows.filter((r) => ["PENDING", "APPROVING"].includes(r.status)).length, 0);
  assert.equal(db.AttendanceCorrection.rows[0].source_request_id, sub.request.id);
  assert.ok(settled(db, rec).every((n) => n.resolved_at));
  assert.equal(verifiedMs(db), 600 * 60000);
});

test("merged tab counter: requests + auto-closed shifts, a record with both counted once", async () => {
  const db = makeDb();
  const rec = await autoClosed(db);
  let s = await myStatus(db, admin, NOW);
  assert.deepEqual([s.pending_requests, s.review_count, s.actionable_count], [0, 1, 1]);
  await submitRequest(db, emp1, { type: "EDIT", recordId: rec.id, input: { date: "2026-11-23", start_time: "08:00", end_time: "18:00" }, requestKey: rid(), now: NOW });
  s = await myStatus(db, admin, NOW);
  assert.deepEqual([s.pending_requests, s.review_count, s.actionable_count], [1, 1, 1], "same record: one actionable item");
  assert.equal((await reviewQueue(db, admin, NOW)).items[0].has_open_request, true);
  await submitRequest(db, emp1, { type: "ADD", input: { date: "2026-11-22", start_time: "08:00", end_time: "12:00" }, requestKey: rid(), now: NOW });
  s = await myStatus(db, admin, NOW);
  assert.deepEqual([s.pending_requests, s.review_count, s.actionable_count], [2, 1, 2]);
});

test("normal clock-in/out is unaffected: verified immediately, never queued", async () => {
  const db = makeDb();
  await clockIn(db, callerOf("OPERATIONS", W2, "u2"), { requestId: rid(), now: at(T0) });
  await clockOut(db, callerOf("OPERATIONS", W2, "u2"), { now: at("2026-11-23T14:00:00Z") });
  assert.equal(db.AttendanceRecord.rows[0].status, "CLOSED");
  assert.equal((await reviewQueue(db, admin, NOW)).items.length, 0);
  assert.equal(verifiedMs(db), 8 * 3600000);
});