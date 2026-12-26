import { EnvironmentId, RunId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";
import { makeThreadFixture } from "../../test-fixtures";
import { replyExcerpt } from "../../state/replyExcerpt";
import { attentionReason, buildInbox } from "./attention";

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
const key = (value: ReturnType<typeof shell>) =>
  scopedThreadKey(scopeThreadRef(value.environmentId, value.id));
const request = {
  id: RuntimeRequestId.make("review"),
  kind: "file-change" as const,
  createdAt: DateTime.makeUnsafe(now),
};
describe("desktop inbox", () => {
  it("keeps live decisions above recovery, then unread replies and individual pins, with no duplicates", () => {
    const blocked = shell("a", { status: "failed", lastErrorClass: "transport_error" });
    const edit = shell("b", { status: "running", pendingRuntimeRequest: request });
    const reply = shell("c", { pinnedAt: DateTime.makeUnsafe(then) });
    const pin = shell("d", {
      pinnedAt: DateTime.makeUnsafe(then),
      lastVisitedAt: DateTime.makeUnsafe(now),
    });
    const { sections, rows } = buildInbox(
      [
        blocked,
        pin,
        edit,
        reply,
        shell("quiet", { latestRunQuiet: true }),
        shell("busy", { status: "running" }),
      ],
      {},
      key(reply),
    );
    expect([...rows.keys()]).toEqual([edit, blocked, reply, pin].map(key));
    expect(sections.needs).toEqual([key(edit), key(blocked)]);
    expect(attentionReason(edit)).toBe("edit");
    expect(attentionReason(blocked)).toBe("connection");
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
    expect(attentionReason(shell("q", { ...limited, limitRecovery: recovery }))).toBeNull();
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
  it("retains a read reply until leaving it, keyed by both run and machine", () => {
    const read = { lastVisitedAt: DateTime.makeUnsafe(now) };
    const one = shell("x", read),
      two = shell("x", {}, "b");
    const reading = { key: key(one), runId };
    expect(buildInbox([one, two], {}, key(one), reading).sections.replies).toEqual([
      key(one),
      key(two),
    ]);
    expect(buildInbox([one, two], {}, key(two), reading).sections.replies).toEqual([key(two)]);
    expect(buildInbox([one], {}, key(one), { ...reading, runId: "old" }).sections.current).toEqual([
      key(one),
    ]);
  });
  it("quotes a final question without upgrading it to an approval and ignores other runs", () => {
    const message = {
      role: "assistant",
      runId,
      streaming: false,
      text: "I compared both.\n\n**Which scale should I use?**",
    } as const;
    const skipped = [
      { ...message, streaming: true },
      { ...message, role: "user" as const },
      { ...message, runId: RunId.make("old") },
    ];
    expect(replyExcerpt(skipped, runId)).toBeNull();
    expect(replyExcerpt([message, ...skipped], runId)).toBe("Which scale should I use?");
    expect(replyExcerpt([{ ...message, text: "a".repeat(800) }], runId)).toHaveLength(240);
    expect(attentionReason(shell("reply"))).toBeNull();
  });
});
