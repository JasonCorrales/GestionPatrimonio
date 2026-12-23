export type IbkrPollingSyncState = {
  jobId: string;
  state: string;
  nextAttemptAt: string | null;
};

type IbkrManualSyncState = IbkrPollingSyncState & { cooldownUntil: string | null };

type IbkrSyncAvailability = { kind: "active" } | { kind: "cooldown"; deadlineMs: number; timestamp: string } | { kind: "ready" };

type IbkrStartConflictPayload = {
  configured: boolean;
  owner: boolean;
  sync: IbkrManualSyncState | null;
  errorCode?: string;
  secondaryErrorCode?: string;
  secondaryErrorStage?: string;
};

export function getIbkrSyncAvailability(sync: IbkrManualSyncState | null | undefined, nowMs: number): IbkrSyncAvailability {
  if (!sync) return { kind: "ready" };
  if (["requested", "pending"].includes(sync.state)) return { kind: "active" };

  const timestamp = sync.cooldownUntil;
  if (["persisted", "failed", "expired"].includes(sync.state) && typeof timestamp === "string") {
    const deadlineMs = Date.parse(timestamp);
    if (Number.isFinite(deadlineMs) && deadlineMs > nowMs) return { kind: "cooldown", deadlineMs, timestamp };
  }
  return { kind: "ready" };
}

export function acceptIbkrStartConflict<T extends IbkrStartConflictPayload>(status: number, payload: T, nowMs: number): T | null {
  if (status !== 409 || payload.errorCode !== "cooldown_active" || payload.configured !== true || payload.owner !== true) return null;
  // A secondary diagnostic on a start conflict means the follow-up status read failed.
  if (payload.secondaryErrorCode || payload.secondaryErrorStage) return null;
  const sync = payload.sync;
  if (!sync || typeof sync.jobId !== "string" || !sync.jobId.trim()) return null;
  return getIbkrSyncAvailability(sync, nowMs).kind === "ready" ? null : payload;
}

export type IbkrPollingDecision =
  | { action: "stop"; canResume: boolean }
  | { action: "poll"; delayMs: number; failedAttempts: number; canResume: false };

const MAX_TRANSIENT_FAILURES = 3;
const BASE_BACKOFF_MS = 10_000;
const MAX_BACKOFF_MS = 60_000;

export function planIbkrPoll(input: {
  sync: IbkrPollingSyncState | null | undefined;
  nowMs: number;
  failedAttempts: number;
}): IbkrPollingDecision {
  if (!input.sync || !["requested", "pending"].includes(input.sync.state) || !input.sync.nextAttemptAt) {
    return { action: "stop", canResume: false };
  }

  if (input.failedAttempts >= MAX_TRANSIENT_FAILURES) {
    return { action: "stop", canResume: true };
  }

  const nextAttemptMs = Date.parse(input.sync.nextAttemptAt);
  const dbDelay = Number.isFinite(nextAttemptMs) ? Math.max(0, nextAttemptMs - input.nowMs) : BASE_BACKOFF_MS;
  const backoff = input.failedAttempts === 0
    ? 0
    : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (input.failedAttempts - 1));

  return {
    action: "poll",
    delayMs: Math.max(dbDelay, backoff),
    failedAttempts: input.failedAttempts,
    canResume: false,
  };
}
