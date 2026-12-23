import test from "node:test";
import assert from "node:assert/strict";

// @ts-expect-error TS5097: native Node TypeScript import requires the .ts suffix.
import { acceptIbkrStartConflict, getIbkrSyncAvailability, planIbkrPoll } from "../../src/ui/ibkrPolling.ts";

test("planIbkrPoll respects DB nextAttempt and bounded transient backoff before resume", () => {
  const now = Date.parse("2024-06-01T12:00:00Z");
  assert.deepEqual(planIbkrPoll({
    nowMs: now,
    failedAttempts: 0,
    sync: { jobId: "job", state: "pending", nextAttemptAt: "2024-06-01T12:02:00Z" },
  }), { action: "poll", delayMs: 120_000, failedAttempts: 0, canResume: false });

  assert.deepEqual(planIbkrPoll({
    nowMs: now,
    failedAttempts: 2,
    sync: { jobId: "job", state: "pending", nextAttemptAt: "2024-06-01T11:59:00Z" },
  }), { action: "poll", delayMs: 20_000, failedAttempts: 2, canResume: false });

  assert.deepEqual(planIbkrPoll({
    nowMs: now,
    failedAttempts: 3,
    sync: { jobId: "job", state: "pending", nextAttemptAt: "2024-06-01T11:59:00Z" },
  }), { action: "stop", canResume: true });
});

test("planIbkrPoll stops when the job is terminal or absent", () => {
  assert.deepEqual(planIbkrPoll({ nowMs: 0, failedAttempts: 0, sync: null }), { action: "stop", canResume: false });
  assert.deepEqual(planIbkrPoll({ nowMs: 0, failedAttempts: 0, sync: { jobId: "job", state: "failed", nextAttemptAt: null } }), { action: "stop", canResume: false });
});

const cooldownUntil = "2024-06-01T12:04:30-06:00";
const deadlineMs = Date.parse(cooldownUntil);
const terminalSync = { jobId: "a2877ed5-3b8e-478e-b55b-d5c2d47bb02e", state: "persisted", nextAttemptAt: null, cooldownUntil };
const conflict = { configured: true, owner: true, errorCode: "cooldown_active", snapshot: { reportDate: "2024-06-01" }, sync: terminalSync };

test("manual start waits on a terminal job only until the server deadline", () => {
  for (const state of ["persisted", "failed", "expired"]) {
    assert.deepEqual(getIbkrSyncAvailability({ ...terminalSync, state }, deadlineMs - 1), { kind: "cooldown", deadlineMs, timestamp: cooldownUntil });
  }
  assert.deepEqual(getIbkrSyncAvailability(terminalSync, deadlineMs), { kind: "ready" });
  assert.deepEqual(getIbkrSyncAvailability(terminalSync, deadlineMs + 1), { kind: "ready" });
  for (const timestamp of [null, "invalid"]) {
    assert.deepEqual(getIbkrSyncAvailability({ ...terminalSync, cooldownUntil: timestamp }, deadlineMs - 1), { kind: "ready" });
  }
  assert.deepEqual(getIbkrSyncAvailability(null, deadlineMs - 1), { kind: "ready" });
});

test("an active job takes precedence over the cooldown for polling and manual resume", () => {
  for (const state of ["requested", "pending"]) {
    const sync = { ...terminalSync, state, nextAttemptAt: "2024-06-01T18:04:31Z" };
    const nowMs = deadlineMs - 1;
    assert.deepEqual(getIbkrSyncAvailability(sync, nowMs), { kind: "active" });
    assert.deepEqual(planIbkrPoll({ sync, nowMs, failedAttempts: 0 }), { action: "poll", delayMs: 1_001, failedAttempts: 0, canResume: false });
    assert.deepEqual(planIbkrPoll({ sync, nowMs, failedAttempts: 3 }), { action: "stop", canResume: true });
  }
});

test("a start conflict can replace stale status with the server's future cooldown", () => {
  assert.strictEqual(acceptIbkrStartConflict(409, conflict, deadlineMs - 1), conflict);
});

test("a start conflict can recover the server's active job independently of cooldown", () => {
  const active = { ...conflict, sync: { ...terminalSync, state: "pending", cooldownUntil: null } };
  assert.strictEqual(acceptIbkrStartConflict(409, active, deadlineMs), active);
});

test("an unexplained start conflict does not supply replacement status or invent a wait or job", () => {
  assert.equal(acceptIbkrStartConflict(502, conflict, deadlineMs - 1), null);
  assert.equal(acceptIbkrStartConflict(409, conflict, deadlineMs), null);
  for (const payload of [
    { ...conflict, errorCode: "unknown" },
    { ...conflict, owner: false },
    { ...conflict, configured: false },
    { ...conflict, snapshot: null, sync: null, secondaryErrorStage: "read", secondaryErrorCode: "unknown" },
    { ...conflict, snapshot: null, secondaryErrorCode: "unknown" },
    { ...conflict, sync: null },
    { ...conflict, sync: { ...terminalSync, cooldownUntil: "invalid" } },
    { ...conflict, sync: { ...terminalSync, state: "other" } },
    { ...conflict, sync: { ...terminalSync, state: "pending", jobId: "" } },
  ]) {
    assert.equal(acceptIbkrStartConflict(409, payload, deadlineMs - 1), null);
  }
});
