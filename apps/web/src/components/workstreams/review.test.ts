import { registrations, resolveRoster } from "@t3tools/client-runtime/desk-roster";
import { EnvironmentId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, it, expect } from "vite-plus/test";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { makeThreadFixture } from "~/test-fixtures";
import {
  arrangeSwarms,
  visibleSwarmRows,
  latestBoard,
  readDecisions,
  hasReceipt,
  nextDecision,
  shellKey,
  type Team,
} from "./review";
import { localPageUrl, localPageSandbox } from "./preferences";

const env = EnvironmentId.make("local-lab");
const group = { id: "garden", name: "Garden" };
const thread = (id: string) => ({
  ...makeThreadFixture({ id: ThreadId.make(id), environmentId: env }),
  group,
});
const [review, lead, grid, reminders, ordinary] = [
  thread("reviews"),
  thread("lead"),
  thread("grid"),
  thread("reminders"),
  thread("map"),
] as const;
const config = {
  name: "Diary",
  groupId: group.id,
  review: shellKey(review),
  lead: shellKey(lead),
  agents: [shellKey(grid), shellKey(reminders)],
};
const team: Team = { config, review, lead, agents: [grid, reminders] };
const run = {
  id: RunId.make("today"),
  status: "completed",
  userMessageId: MessageId.make("asked"),
} as const;
const snapshot = (text: string, id = "list") => ({
  id: MessageId.make(id),
  text: "## Review\n" + text,
  streaming: false,
  role: "assistant" as const,
  createdBy: "agent" as const,
  runId: run.id,
});
const line = "1. **CAL-1** Start the week on Sunday? [Layout](t3-thread://v1/grid)";
const other = "2. **CAL-2** Show week numbers? [Layout](t3-thread://v1/grid)";
const two =
  "3. **CAL-3** Split events? [Layout](t3-thread://v1/grid)\n   Use one reminder. [Alerts](t3-thread://v1/reminders)";
const list = latestBoard([snapshot([line, other, two].join("\n"))], env, [run], lead.id);

describe("native threads in a local swarm", () => {
  it("keeps open swarm members visible and excludes working duplicates", () => {
    const shelves = {
      pinnedThreads: [],
      activeThreads: [review, lead, grid, ordinary],
      workingThreads: [reminders],
    };
    const rows = (mode: "folded" | "closed" | "open", current: string | null = null) =>
      visibleSwarmRows(
        shelves,
        [config],
        mode === "folded" ? [config.review] : [],
        mode === "open" ? [config.review] : [],
        current,
      );
    expect(rows("folded").activeThreads).toEqual([review, ordinary]);
    expect(rows("folded", shellKey(grid)).activeThreads).toEqual([review, grid, ordinary]);
    expect(rows("closed").activeThreads).toEqual([review, lead, ordinary]);
    expect(rows("open").activeThreads).toEqual([review, lead, grid, ordinary]);
    expect(rows("open").workingThreads).toEqual([reminders]);
    expect(rows("open", shellKey(reminders)).activeThreads).not.toContain(reminders);
  });
  it("leaves runs in Working and the pinned review in place while the lead works", () => {
    const pinned = { ...review, pinnedAt: "2026-12-01T00:00:00Z" };
    const native = {
      pinnedThreads: [ordinary, pinned, grid, reminders],
      activeThreads: [],
      workingThreads: [lead],
    };
    const shown = arrangeSwarms(native, [config]);
    expect(shown.pinnedThreads).toEqual([pinned, ordinary]);
    expect(shown.workingThreads).toEqual([lead]);
    expect(shown.byReview.get(config.review)?.agents).toEqual([grid, reminders]);
    expect(native.pinnedThreads).toEqual([ordinary, pinned, grid, reminders]);
    expect(arrangeSwarms(native, []).pinnedThreads).toBe(native.pinnedThreads);
  });
  it("keeps the swarm at the edge even when a regular thread is interrupted", () => {
    const stopped = {
      ...presentThreadShell(env, {
        ...thread("interrupted").source,
        status: "interrupted",
        latestRunId: run.id,
      }),
      group,
    };
    const regular = thread("other");
    const shelves = {
      activeThreads: [ordinary, lead, stopped, review, regular],
      pinnedThreads: [],
      workingThreads: [],
    };
    expect(arrangeSwarms(shelves, [config]).activeThreads).toEqual([
      review,
      stopped,
      ordinary,
      regular,
    ]);
  });
  it("leaves membership alone on a missing anchor, moved lead, duplicate role or project filter", () => {
    for (const activeThreads of [
      [grid, lead],
      [review, grid, { ...lead, group: null }],
      [review, grid],
    ]) {
      const placed = arrangeSwarms({ activeThreads, pinnedThreads: [], workingThreads: [] }, [
        config,
      ]);
      expect(placed.byReview.size).toBe(0);
      expect(placed.activeThreads).toEqual(activeThreads);
    }
    expect(
      arrangeSwarms(
        { activeThreads: [review, lead, grid], pinnedThreads: [], workingThreads: [] },
        [{ ...config, agents: [config.lead] }],
      ).byReview.size,
    ).toBe(0);
  });
  it("can show two independent queues in the same group without folding their independent neighbor", () => {
    const second = thread("second"),
      captain = thread("captain");
    const placed = arrangeSwarms(
      {
        activeThreads: [grid, ordinary, second, lead, review, captain],
        pinnedThreads: [],
        workingThreads: [],
      },
      [config, { ...config, review: shellKey(second), lead: shellKey(captain), agents: [] }],
    );
    expect(placed.activeThreads).toEqual([second, review, ordinary]);
    expect(placed.byReview.size).toBe(2);
  });
});

describe("ordered reviews", () => {
  it("keeps multiple decisions per discussion, routes cross-thread questions to lead", () => {
    const { decisions, invalid } = readDecisions(team, list);
    expect(invalid).toBe(false);
    expect(decisions.map((d) => d.target.id)).toEqual(["grid", "grid", "lead"]);
    expect(decisions[0]?.question).toBe("Start the week on Sunday?");
    expect(decisions[0]?.id).not.toBe(decisions[1]?.id);
    expect(decisions[2]?.related.map((m) => m.thread.id)).toEqual(["grid", "reminders"]);
    expect(decisions[2]?.note).toBe("Use one reminder.");
    expect(nextDecision(decisions, decisions[1]!.id, [decisions[2]!.id])).toBe(decisions[0]);
    expect(
      nextDecision(decisions, decisions[1]!.id, [decisions[0]!.id, decisions[2]!.id]),
    ).toBeNull();
  });
  it("survives reorder, republishing, renames and local resolution by ID", () => {
    const initial = readDecisions(team, list).decisions;
    const revised = readDecisions(
      team,
      latestBoard(
        [snapshot(other + "\n" + line.replace("Layout", "New title"), "second")],
        env,
        [run],
        lead.id,
      ),
    ).decisions;
    expect(revised[1]?.id).toBe(initial[0]?.id);
    expect(revised[0]?.id).toBe(initial[1]?.id);
    expect(revised[1]?.token).toBe("reviews/CAL-1");
  });
  it("keeps the last good snapshot through streaming, failed or malformed replacements", () => {
    const good = snapshot(line);
    for (const bad of [
      { ...snapshot(other), streaming: true },
      { ...snapshot(other), runId: RunId.make("failed") },
      snapshot("1. ignored"),
      snapshot(line + "\n" + line),
    ]) {
      const board = latestBoard([good, bad], env, [run], lead.id);
      expect(board?.entries[0]?.question).toBe("Start the week on Sunday?");
    }
    expect(latestBoard([good, snapshot("")], env, [run], lead.id)?.entries).toHaveLength(0);
  });
  it("accepts an ordinary lead relay and rejects other user-role agents", () => {
    const relay = {
      ...snapshot(line),
      role: "user" as const,
      createdBy: "agent" as const,
      senderThreadId: lead.id,
    };
    expect(latestBoard([relay], env, [], lead.id)?.entries).toHaveLength(1);
    expect(latestBoard([relay], env, [], grid.id)).toBeNull();
  });
  it("uses the lead for Grok, missing or out-of-scope sources without following arbitrary links", () => {
    const grok = { ...grid, modelSelection: { ...grid.modelSelection, model: "grok-4" } };
    expect(readDecisions({ ...team, agents: [grok] }, list).decisions[0]?.target).toBe(lead);
    expect(readDecisions(team, list, () => "cursor").decisions[0]?.target).toBe(lead);
    expect(readDecisions(team, list, () => "grok").decisions[0]?.target).toBe(lead);
    expect(readDecisions(team, list, () => "codex").decisions[0]?.target).toBe(grid);
    const absent = readDecisions({ ...team, agents: [] }, list);
    expect(absent.invalid).toBe(true);
    expect(absent.decisions[0]?.target).toBe(lead);
    const external = latestBoard(
      [snapshot(line.replace("v1/grid", "v2/elsewhere/grid"))],
      env,
      [run],
      lead.id,
    );
    expect(readDecisions(team, external).decisions[0]?.related).toEqual([]);
  });
});
describe("explicit session receipt", () => {
  const token = "reviews/CAL-1";
  const user = {
    id: run.userMessageId,
    runId: run.id,
    role: "user" as const,
    text: "Monday",
    streaming: false,
    createdBy: "user" as const,
    attachments: [],
  };
  const result = {
    ...user,
    id: MessageId.make("answer"),
    role: "assistant" as const,
    createdBy: "agent" as const,
    text: "Review complete · " + token,
  };
  it("accepts only the local message, exact completed response and same active run", () => {
    expect(hasReceipt([user, result], run, token, user.id)).toBe(true);
    expect(hasReceipt([user, result], run, token, undefined)).toBe(false);
    expect(hasReceipt([user, result], run, token, "someone-else")).toBe(false);
    expect(hasReceipt([user, result], { ...run, status: "interrupted" }, token, user.id)).toBe(
      false,
    );
    expect(hasReceipt([user, result], { ...run, id: RunId.make("other") }, token, user.id)).toBe(
      false,
    );
    expect(hasReceipt([{ ...user, createdBy: "agent" }, result], run, token, user.id)).toBe(false);
  });
  it("keeps anything substantive, multipart, unrelated or still streaming on screen", () => {
    for (const text of ["Done", result.text + ". One thing to see.", result.text + "2"])
      expect(hasReceipt([user, { ...result, text }], run, token, user.id)).toBe(false);
    expect(hasReceipt([user, result, result], run, token, user.id)).toBe(false);
    expect(hasReceipt([user, { ...result, streaming: true }], run, token, user.id)).toBe(false);
  });
});
it("limits local page settings to loopback without credentials or query strings", () => {
  expect(localPageUrl("http://localhost:8101/home")).toBe("http://localhost:8101/home");
  expect(localPageUrl("http://[::1]/")).toBe("http://[::1]/");
  for (const url of [
    "https://example.org",
    "file:///tmp/x",
    "http://localhost@other",
    "http://a:b@127.0.0.1/",
    "http://localhost/#id",
    "http://localhost/?id=1",
    "//localhost/",
  ])
    expect(localPageUrl(url)).toBeNull();
});

it("preserves the origin only for a distinct local page", () => {
  const origin = "http://localhost";
  const allowed = "allow-scripts allow-same-origin";
  expect(localPageSandbox("http://localhost:80/home", origin)).toBe("allow-scripts");
  expect(localPageSandbox("http://localhost/tracker", origin)).toBe("allow-scripts");
  expect(localPageSandbox("https://example.org/", origin)).toBe("allow-scripts");
  expect(localPageSandbox("http://localhost:8101/home", origin)).toBe(allowed);
  expect(localPageSandbox("http://127.0.0.1/tracker", "t3code://app")).toBe(allowed);
});

describe("T3 Code roster messages", () => {
  const send = (text: string, senderThreadId = lead.id) => ({
    ...snapshot(""),
    role: "user" as const,
    creationSource: "mcp" as const,
    senderThreadId,
    text,
  });
  const start = send('## Swarm\n["grid"]');
  const update = send('## Swarm\n["reminders"]');
  const dissolve = send("## Dissolve swarm");
  const read = (...messages: Parameters<typeof registrations>[0]) =>
    resolveRoster(
      review,
      "Diary",
      [review, lead, grid, reminders, ordinary],
      registrations(messages),
    );
  it("rebuilds a replacement roster from history and never folds unlisted peers", () => {
    expect(read(start)?.agents).toEqual([shellKey(grid)]);
    expect(read(start, update)).toEqual({ ...config, agents: [shellKey(reminders)] });
    expect(read(start, update, dissolve)).toBeNull();
    expect(read(start, dissolve, update)?.agents).toEqual([shellKey(reminders)]);
    expect(read(start, send("## Swarm\n[]"))?.agents).toEqual([]);
  });
  it("ignores malformed snapshots, duplicate roles, missing members, echoes and other senders", () => {
    for (const body of [
      "bad",
      '["grid","grid"]',
      '["lead"]',
      '["reviews"]',
      '["elsewhere"]',
      "[1]",
    ]) {
      expect(read(start, send("## Swarm\n" + body))).toEqual(read(start));
    }
    expect(
      read(
        start,
        { ...update, role: "assistant" },
        send(dissolve.text, grid.id),
        { ...update, streaming: true },
        { ...update, creationSource: "web" },
      ),
    ).toEqual(read(start));
    expect(read(send("Start", ordinary.id), start)).toBeNull();
    expect(read(start, dissolve, send("## Swarm\ninvalid"))).toBeNull();
  });
  it("requires a direct user assignment for an existing user-started Review", () => {
    const user = {
      ...snapshot(""),
      role: "user" as const,
      createdBy: "user" as const,
      creationSource: "mobile" as const,
      text: "Hello",
    };
    expect(read(user, start)).toBeNull();
    expect(read(user, send("## Swarm lead lead"), start)).toBeNull();
    expect(read(user, { ...user, text: "## Swarm lead lead" }, start)).toEqual(read(start));
  });
});
