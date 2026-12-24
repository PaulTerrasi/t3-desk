import { EnvironmentId, RunId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";
import { makeThreadFixture } from "../../test-fixtures";
import { attentionReason, quickReason } from "./attention";

const then = "2026-04-10T10:00:00.000Z";
const now = "2026-04-10T11:00:00.000Z";
const runId = RunId.make("latest");
const shell = (id: string, changes: Partial<OrchestrationV2ThreadShell> = {}, machine = "a") =>
  presentThreadShell(EnvironmentId.make(machine), {
    ...makeThreadFixture({ id: ThreadId.make(id) }).source,
    status: "completed",
    latestRunId: runId,
    latestRunCompletedAt: DateTime.makeUnsafe(now),
    lastVisitedAt: DateTime.makeUnsafe(then),
    ...changes,
  });
const request = {
  id: RuntimeRequestId.make("review"),
  kind: "file-change" as const,
  createdAt: DateTime.makeUnsafe(now),
};
describe("desktop attention labels", () => {
  it("does not treat ordinary background work or unread replies as requests", () => {
    expect(attentionReason(shell("a", { status: "running", pendingRuntimeRequest: request }))).toBe(
      "edit",
    );
    expect(
      attentionReason(shell("b", { status: "failed", lastErrorClass: "transport_error" })),
    ).toBe("connection");
    expect(attentionReason(shell("c", { status: "running" }))).toBeNull();
    expect(attentionReason(shell("d", { status: "waiting" }))).toBeNull();
    expect(attentionReason(shell("e"))).toBeNull();
  });
  it("raises sign-in, approval and private requests but never ordinary input or a background wait", () => {
    const input = { ...request, kind: "user_input" as const };
    expect(
      quickReason(
        shell("sign", {
          status: "failed",
          lastErrorClass: "permission_error",
          lastErrorCode: "auth_required",
        }),
      ),
    ).toBe("signin");
    expect(
      quickReason(shell("secret", { pendingRuntimeRequest: { ...input, userOnly: true } })),
    ).toBe("private");
    expect(quickReason(shell("question", { pendingRuntimeRequest: input }))).toBeNull();
    expect(quickReason(shell("approval", { pendingRuntimeRequest: request }))).toBe("edit");
    expect(quickReason(shell("wait", { status: "running", blockedOnThreadWait: true }))).toBeNull();
  });
  it("distinguishes an interruption from a requested stop even after viewing it", () => {
    const interrupted = { status: "interrupted", lastVisitedAt: DateTime.makeUnsafe(now) } as const;
    expect(attentionReason(shell("x", interrupted))).toBe("interrupted");
    expect(
      attentionReason(shell("x", { ...interrupted, latestRunStopRequested: true })),
    ).toBeNull();
    expect(
      attentionReason(shell("x", { ...interrupted, activityRunStatus: "running" })),
    ).toBeNull();
  });
  it("does not ask for a decision on a matching auto-resume, auth refresh or obsolete plan", () => {
    const limited = { status: "failed", lastErrorClass: "usage_limit" } as const;
    expect(attentionReason(shell("q", limited))).toBe("limit");
    const recovery = { runId, resetAt: now, autoResume: true };
    const scheduled = {
      ...limited,
      limitRecovery: recovery,
      usageLimitResetAt: now,
      latestRunCompletedAt: DateTime.makeUnsafe(then),
    };
    expect(attentionReason(shell("q", scheduled))).toBeNull();
    expect(quickReason(shell("q", { ...scheduled, usageLimitResetAt: then }))).toBe("limit");
    expect(
      quickReason(shell("q", { ...scheduled, limitRecovery: { ...recovery, autoResume: false } })),
    ).toBe("limit");
    expect(attentionReason(shell("q", { ...limited, limitRecovery: recovery }))).toBe("limit");
    expect(
      attentionReason(
        shell("q", { ...limited, limitRecovery: { ...recovery, runId: RunId.make("old") } }),
      ),
    ).toBe("limit");
    expect(
      attentionReason(shell("x", { pendingRuntimeRequest: { ...request, kind: "auth_refresh" } })),
    ).toBeNull();
    expect(attentionReason(shell("x", { hasActionableProposedPlan: true }))).toBeNull();
    expect(
      attentionReason(shell("x", { hasActionableProposedPlan: true, interactionMode: "plan" })),
    ).toBe("plan");
  });
});
