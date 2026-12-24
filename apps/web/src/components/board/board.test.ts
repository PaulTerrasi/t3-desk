import type { IssueListEntry } from "@t3tools/contracts/issue";
import type { PullRequestListEntry } from "@t3tools/contracts/pullRequest";
import { it, expect } from "vite-plus/test";
import { groupWork, address } from "./group";
import { taskId, startWork, isOpen, type Item, type Project, type WorkClient } from "./workItems";

const a = { id: "a", environmentId: "local", title: "Atlas" } as Project;
const b = { ...a, id: "b", title: "Bay" } as Project;
const t = {
  host: "github.com",
  projectId: a.id,
  scope: "demo/atlas",
  tracker: "github",
  key: "7",
  state: { category: "open", name: "Active" },
  title: "Map",
  milestone: "One",
  url: "https://github.com/demo/atlas/issues/7",
} as unknown as IssueListEntry;
const pr = {
  host: "github.com",
  projectId: b.id,
  repository: "demo/bay",
  number: 2,
  title: "Add map",
  state: "open",
  url: "https://github.com/demo/bay/pull/2",
} as unknown as PullRequestListEntry;
it("attaches cross-project work from stock detail, retains its execution project and deduplicates", () => {
  const duplicate = { ...pr, projectId: a.id };
  const groups = groupWork(
    [
      { project: b, rows: [pr, pr] },
      { project: a, rows: [t, duplicate] },
    ],
    new Map([[address(a, t), [pr.url, pr.url]]]),
  );
  expect(groups).toHaveLength(1);
  const group = groups[0]![1];
  expect(group.milestone).toBe("One");
  expect(group.rows).toHaveLength(1);
  expect(group.rows[0]!.children.map((c) => c.project)).toEqual([b]);
});
it("leaves the PR open without a done ticket or an invented milestone", () => {
  const done = { ...t, state: { category: "open", name: "Done" } } as Item;
  expect(isOpen(done)).toBe(false);
  const groups = groupWork(
    [
      { project: a, rows: [done] },
      { project: b, rows: [pr] },
    ],
    new Map([[address(a, t), [pr.url]]]),
  );
  expect(groups).toHaveLength(1);
  expect(groups[0]![1].milestone).toBeUndefined();
  expect(groups[0]![1].rows.map((r) => r.row)).toEqual([pr]);
});
it("uses supplied relationships once, links a second parent, and ignores archives", () => {
  const pr2 = {
    ...pr,
    tickets: [
      { repository: "demo/atlas", number: 7, title: "Map" },
      { repository: "demo/atlas", number: 8, title: "Stops" },
    ],
  } as Item;
  const t2 = { ...t, key: "8" } as Item;
  const result = groupWork(
    [
      { project: a, rows: [t, t2] },
      { project: b, rows: [pr2] },
      { project: { ...b, archivedAt: "2026-01-01" }, rows: [{ ...pr, number: 6 } as Item] },
    ],
    new Map(),
  );
  expect(result.flatMap(([, g]) => g.rows.map((r) => [r.children.length, r.also.length]))).toEqual([
    [1, 0],
    [0, 1],
  ]);
});
it("returns the linked ticket thread without launching or dispatching", async () => {
  const c = { links: async () => [{ projectId: a.id, id: "existing" }] } as unknown as WorkClient;
  const result = await startWork(
    c,
    { project: a, row: t, tickets: [t], repository: "demo/atlas" },
    [],
  );
  expect(result.id).toBe("existing");
});

it("keeps separate Linear plans with identical milestone names and excludes inactive projects", async () => {
  const ticket = (id: string, milestoneId: string, active = true) =>
    ({
      ...t,
      tracker: "linear",
      scope: "maps",
      key: id + milestoneId,
      planningProject: { id, name: "Roads " + id, status: "Started", active },
      milestoneId,
    }) as Item;
  const groups = groupWork(
    [
      {
        project: a,
        rows: [ticket("p", "A"), ticket("p", "B"), ticket("q", "A"), ticket("retired", "C", false)],
      },
    ],
    new Map(),
  );
  expect(groups).toHaveLength(3);
  const ids = await Promise.all(
    groups.map(([, g]) =>
      taskId({ ...g, planning: true, row: g.rows[0]!.row, tickets: g.rows.map((r) => r.row) }),
    ),
  );
  expect(new Set(ids).size).toBe(3);
});
it("uses only open changes from enriched ticket rows, preserving a link outside loaded projects", () => {
  const link = { ...pr, closesIssue: false };
  const row = {
    ...t,
    relatedChanges: [
      link,
      { ...link, state: "closed", url: "https://example.org/closed" },
      { ...link, url: "https://example.org/open" },
      { ...link, url: "javascript:void(0)" },
    ],
  } as Item;
  const groups = groupWork(
    [
      { project: a, rows: [row] },
      { project: b, rows: [pr] },
    ],
    new Map(),
  );
  expect(groups[0]![1].rows[0]!.children).toHaveLength(1);
  expect(groups[0]![1].rows[0]!.external).toEqual(["https://example.org/open"]);
});

import { vi } from "vite-plus/test";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { desktopDefaults } from "./desktopDefaults";
import { stopWatch, type Shell } from "./workItems";

const chosen = { instanceId: ProviderInstanceId.make("codex"), model: "chosen", options: [] };
function defaultsFor(mode: Shell["runtimeMode"], workspace: "local" | "worktree") {
  return desktopDefaults({
    source: { ...b, workspaceRoot: "/demo/bay" } as EnvironmentProject,
    settings: {
      ...DEFAULT_SERVER_SETTINGS,
      projectSettingsOverrides: {
        [b.id]: {
          defaultModelSelection: chosen,
          defaultRuntimeMode: mode,
          defaultThreadEnvMode: workspace,
          newWorktreesStartFromOrigin: true,
        },
      },
    },
    providers: [],
    file: null,
    newProjectsRoot: null,
    projectHasThreads: true,
    fallback: null,
  });
}
it.each(["full-access", "auto", "approval-required", "auto-accept-edits"] as const)(
  "preserves %s for new work and leaves the existing thread context alone",
  async (mode) => {
    const defaults = defaultsFor(mode, "worktree");
    expect(defaults).toEqual({
      modelSelection: chosen,
      runtimeMode: mode,
      workspaceStrategy: { type: "worktree", startFromOrigin: true },
    });
    expect(defaultsFor(mode, "local").workspaceStrategy).toEqual({ type: "root" });
    const launch = vi.fn(async (_env: unknown, input: { threadId: string }) => input.threadId);
    const dispatch = vi.fn(async (_env: unknown, _command: unknown) => {});
    const client = {
      launch,
      dispatch,
      links: async () => [],
      taskState: async () => "missing",
      defaults: async () => defaults,
    } as unknown as WorkClient;
    const task = { project: b, repository: pr.repository, row: pr, tickets: [pr] };
    const shell = {
      id: "watched",
      projectId: b.id,
      environmentId: b.environmentId,
      runtimeMode: mode,
      pullRequests: [{ ...pr, watch: true, source: "manual" }],
    } as unknown as Shell;
    const store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key),
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    try {
      await startWork(client, task, [shell]);
      expect(launch).not.toHaveBeenCalled();
      const reuse = dispatch.mock.calls[0]![1];
      expect(reuse).toMatchObject({ type: "message.dispatch", threadId: "watched" });
      for (const key of ["runtimeMode", "modelSelection", "workspaceStrategy", "interactionMode"])
        expect(reuse).not.toHaveProperty(key);
      await stopWatch(client, pr, shell);
      expect(dispatch.mock.calls[1]![1]).toMatchObject({
        type: "thread.pull-request.watch",
        watching: false,
        threadId: "watched",
      });
      await startWork(client, task, []);
      expect(launch.mock.calls[0]![1]).toMatchObject({
        ...defaults,
        interactionMode: "default",
        projectId: b.id,
      });
      await startWork(
        client,
        { ...task, planning: true, milestone: "Map" },
        [],
        "Order these stops",
      );
      expect(launch.mock.calls[1]![1]).toMatchObject({
        ...defaults,
        interactionMode: "plan",
        initialMessage: { text: "Order these stops" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
import type { OrchestrationV2ThreadLaunchInput } from "@t3tools/contracts/orchestrationV2";
import type { Task } from "./workItems";

const ticket: Task = { project: a, row: t, repository: t.scope, tickets: [t] };
const cases: [string, Task][] = [
  ["ticket", ticket],
  ["review", { project: b, row: pr, repository: pr.repository, tickets: [pr] }],
  ["plan", { ...ticket, planning: true, milestone: "One" }],
];

function fixture(task: Task) {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  const reserved = new Set<string>();
  const active = new Set<string>();
  const calls: OrchestrationV2ThreadLaunchInput[] = [];
  const dispatch = vi.fn(async (_env: unknown, _input: unknown) => {});
  const client: WorkClient = {
    list: async () => ({ entries: [] }),
    links: async () => [],
    defaults: async () => defaultsFor("full-access", "worktree"),
    taskState: async (_project, id) =>
      active.has(id) ? "active" : reserved.has(id) ? "retired" : "missing",
    launch: async (_env, input) => {
      if (!input.threadId) throw Error("Expected a board thread id.");
      calls.push(input);
      if (reserved.has(input.threadId)) return null;
      reserved.add(input.threadId);
      active.add(input.threadId);
      return input.threadId;
    },
    open: () => {},
    dispatch,
  };
  return {
    client,
    active,
    reserved,
    calls,
    dispatch,
    store,
    send: () => startWork(client, task, [], "Check the map"),
  };
}

it.each(cases)(
  "restarts an archived %s after reload and reuses the replacement",
  async (_, task) => {
    const f = fixture(task);
    try {
      const first = await f.send();
      expect(first.id).toBe(await taskId(task));
      f.active.clear();
      // Archived tickets and reviews remain in the link RPC. Plans have no link.
      f.client.links = async () =>
        [
          { id: first.id, projectId: task.project.id, archivedAt: "2026-12-01" },
        ] as unknown as Awaited<ReturnType<WorkClient["links"]>>;
      const next = await startWork(f.client, task, [], "Check the map", first.id);
      expect(next.id).not.toBe(first.id);
      expect(f.calls[1]).toMatchObject({
        runtimeMode: "full-access",
        interactionMode: task.planning ? "plan" : "default",
      });
      expect((await f.send()).id).toBe(next.id);
      expect(f.calls).toHaveLength(2);
      f.active.clear();
      const third = await f.send();
      expect(new Set([first.id, next.id, third.id]).size).toBe(3);
      expect(f.calls).toHaveLength(3);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it.each(cases)(
  "keeps %s ids stable on timeout, including after an archived generation",
  async (_, task) => {
    const f = fixture(task);
    try {
      const first = await f.send();
      f.active.clear();
      const launch = f.client.launch;
      let saved: OrchestrationV2ThreadLaunchInput | undefined;
      f.client.launch = async (_env, input) => {
        saved = input;
        throw Error("timed out");
      };
      await expect(f.send()).rejects.toThrow("timed out");
      expect(saved?.threadId).not.toBe(first.id);
      f.client.launch = async (env, input) => {
        await launch(env, input);
        throw Error("lost acknowledgement");
      };
      await expect(f.send()).rejects.toThrow("lost acknowledgement");
      expect(f.calls[1]).toEqual(saved);
      f.client.launch = launch;
      f.dispatch.mockClear();
      expect((await f.send()).id).toBe(saved?.threadId);
      expect(f.calls).toHaveLength(2);
      expect(
        f.dispatch.mock.calls.some(
          ([, command]) => (command as { type: string }).type === "message.dispatch",
        ),
      ).toBe(false);
      expect(f.store.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  },
);

it("does not fork a racing executor or retry on an ambiguous failure", async () => {
  const f = fixture(ticket);
  try {
    const id = await taskId(ticket);
    const launch = vi.fn(async () => {
      f.active.add(id);
      return null;
    });
    f.client.launch = launch;
    expect((await f.send()).id).toBe(id);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(f.dispatch).not.toHaveBeenCalled();
    f.active.clear();
    f.client.taskState = async () => {
      throw Error("offline");
    };
    await expect(f.send()).rejects.toThrow("offline");
    expect(launch).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("skips reserved tombstones and reuses an unlinked visible successor", async () => {
  const f = fixture(ticket);
  try {
    const base = await taskId(ticket);
    f.reserved.add(base);
    f.client.taskState = async () => "missing";
    const next = await f.send();
    expect(next.id).not.toBe(base);
    const shell = (id: string) =>
      ({
        id,
        projectId: a.id,
        environmentId: a.environmentId,
        issues: [],
        pullRequests: [],
      }) as unknown as Shell;
    const found = await startWork(f.client, ticket, [
      { ...shell(base), deletedAt: "2026-12-01" } as unknown as Shell,
      shell(next.id),
    ]);
    expect(found.id).toBe(next.id);
    expect(f.calls).toHaveLength(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
