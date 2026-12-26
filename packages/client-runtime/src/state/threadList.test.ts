import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type { EnvironmentThreadShell } from "./models.ts";
import { partitionThreadList } from "./threadList.ts";

function shell(id: string, snoozedUntil: string | null): EnvironmentThreadShell {
  const thread: Partial<EnvironmentThreadShell> = {
    id: ThreadId.make(id),
    environmentId: EnvironmentId.make("env-a"),
    projectId: ProjectId.make("project-a"),
    title: id,
    updatedAt: "2026-04-10T00:00:00.000Z",
    archivedAt: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: ThreadId.make(id) },
    snoozedUntil,
  };
  return thread as EnvironmentThreadShell;
}

describe("partitionThreadList", () => {
  it("orders snoozed threads by wake time, missing or invalid wakes first, ties in input order", () => {
    const partition = partitionThreadList({
      threads: [
        shell("late", "2026-04-12T09:00:00.000Z"),
        shell("tie-a", "2026-04-11T09:00:00.000Z"),
        shell("invalid", "not a date"),
        shell("early", "2026-04-10T13:00:00.000Z"),
        shell("tie-b", "2026-04-11T09:00:00.000Z"),
        shell("missing", null),
      ],
      now: "2026-04-10T12:00:00.000Z",
      overrideThread: (thread) => ({ section: "snoozed", thread }),
    });

    expect(partition.snoozedThreads.map((thread) => thread.id)).toEqual([
      "invalid",
      "missing",
      "early",
      "tie-a",
      "tie-b",
      "late",
    ]);
  });
});

it("separates busy group members without losing pins, snoozes or the stock layout", () => {
  const now = "2026-04-10T12:00:00.000Z";
  const group = { id: "g", name: "Analysis" };
  const member = (id: string) => ({
    ...shell(id, null),
    group,
    createdAt: now,
    pinnedAt: null as string | null,
    latestRun: null,
    runtime: null,
    remoteWorking: true,
    hasPendingApprovals: false,
    settledOverride: null,
    pinOrderKey: null,
  });
  const pinned = { ...member("pinned"), pinnedAt: now };
  const threads = [
    pinned,
    member("busy"),
    { ...member("approve"), hasPendingApprovals: true },
    { ...member("later"), snoozedUntil: "2026-04-11T00:00:00.000Z", snoozedAt: now },
    { ...member("settled"), settledOverride: "settled" as const },
  ];
  const input = { threads, now, workingShelfEnabled: true };
  const ids = (items: readonly EnvironmentThreadShell[]) => items.map((t) => t.id).sort();
  const split = partitionThreadList({ ...input, splitWorkingGroups: true });
  expect(ids(split.workingThreads)).toEqual(["busy", "pinned"]);
  expect(ids(split.activeThreads)).toEqual(["approve"]);
  expect(ids(split.snoozedThreads)).toEqual(["later"]);
  expect(ids(split.settledThreads)).toEqual(["settled"]);
  expect(ids(split.searchableThreads)).toEqual(["approve", "busy", "later", "pinned", "settled"]);
  expect(partitionThreadList(input).workingThreads).toHaveLength(0);
  expect(
    partitionThreadList({ ...input, splitWorkingGroups: true, workingShelfEnabled: false })
      .workingThreads,
  ).toHaveLength(0);
  const returned = partitionThreadList({
    ...input,
    splitWorkingGroups: true,
    threads: threads.map((t) => ({ ...t, remoteWorking: false })),
  });
  expect(ids(returned.pinnedThreads)).toEqual(["approve", "busy", "pinned"]);
  expect(returned.pinnedThreads.find((t) => t.id === pinned.id)).toMatchObject({
    group,
    pinnedAt: now,
  });
});
