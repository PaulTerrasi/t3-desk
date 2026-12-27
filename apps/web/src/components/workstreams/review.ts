import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import {
  replaceThreadLinks,
  threadLinkCandidates,
  threadLinkLabelText,
} from "@t3tools/shared/threadLinks";
import { attentionReason, quickReason } from "../sidebar/attention";
import type { Swarm } from "./preferences";

export const shellKey = (t: Pick<Thread, "id" | "environmentId">) =>
  scopedThreadKey(scopeThreadRef(t.environmentId, t.id));

export interface Team {
  readonly config: Swarm;
  readonly review: Thread;
  readonly lead: Thread;
  readonly agents: readonly Thread[];
}

interface Shelves {
  readonly pinnedThreads: readonly Thread[];
  readonly activeThreads: readonly Thread[];
  readonly workingThreads: readonly Thread[];
}

// A swarm is a view of one group, anchored on the ordinary review thread.
// Do not hide anyone if that thread or its lead was moved out, snoozed, settled or filtered.
export function arrangeSwarms(shelves: Shelves, configs: readonly Swarm[]) {
  const byReview = new Map<string, Team>();
  const folded = new Set<string>();
  if (!configs.length) return { ...shelves, byReview };
  const awake = [...shelves.pinnedThreads, ...shelves.activeThreads];
  const anchorKeys = new Set(awake.map(shellKey));
  const all = new Map([...awake, ...shelves.workingThreads].map((t) => [shellKey(t), t]));
  for (const config of configs) {
    if (!anchorKeys.has(config.review)) continue;
    const review = all.get(config.review),
      lead = all.get(config.lead);
    const keys = [config.review, config.lead, ...config.agents];
    if (
      !review ||
      !lead ||
      review.group?.id !== config.groupId ||
      lead.group?.id !== config.groupId ||
      new Set(keys).size !== keys.length ||
      keys.some((k) => folded.has(k) || byReview.has(k))
    )
      continue;
    const agents = config.agents
      .map((k) => all.get(k))
      .filter((t): t is Thread => !!t && t.group?.id === config.groupId);
    byReview.set(config.review, { config, review, lead, agents });
    for (const t of [lead, ...agents]) {
      folded.add(shellKey(t));
    }
  }
  const place = (threads: readonly Thread[]) => {
    // Keep the relative order of workstreams and of ordinary threads within a group.
    // Anchor swarms at the top edge so a blocker never splits the ordinary rows.
    const groups = new Map<string, Thread[]>();
    for (const t of threads) {
      if (!t.group || folded.has(shellKey(t))) continue;
      const members = groups.get(t.group.id) ?? [];
      members.push(t);
      groups.set(t.group.id, members);
    }
    const shown: Thread[] = [];
    for (const t of threads) {
      if (!t.group) {
        shown.push(t);
        continue;
      }
      const members = groups.get(t.group.id);
      if (!members) continue;
      groups.delete(t.group.id);
      const rank = (item: Thread) => (byReview.has(shellKey(item)) ? 0 : quickReason(item) ? 1 : 2);
      shown.push(...members.sort((a, b) => rank(a) - rank(b)));
    }
    return shown;
  };
  return {
    byReview,
    pinnedThreads: place(shelves.pinnedThreads),
    activeThreads: place(shelves.activeThreads),
    workingThreads: shelves.workingThreads,
  };
}

// The row list drives keyboard navigation, selection and menus as well as painting.
export function visibleSwarmRows(
  shelves: Shelves,
  configs: readonly Swarm[],
  folded: readonly string[],
  expanded: readonly string[],
  current: string | null,
) {
  const view = arrangeSwarms(shelves, configs);
  if (!view.byReview.size) return view;
  const working = new Set(shelves.workingThreads.map(shellKey));
  const show = (rows: readonly Thread[]) =>
    rows.flatMap((row) => {
      const key = shellKey(row);
      const team = view.byReview.get(key);
      if (!team) return [row];
      const open = !folded.includes(key);
      const workers = open && expanded.includes(key);
      return [
        row,
        ...[team.lead, ...team.agents].filter((member) => {
          const id = shellKey(member);
          if (working.has(id)) return false;
          return (
            id === current || !!attentionReason(member) || (member === team.lead ? open : workers)
          );
        }),
      ];
    });
  return {
    ...view,
    pinnedThreads: show(view.pinnedThreads),
    activeThreads: show(view.activeThreads),
  };
}

interface Mention {
  readonly key: string;
  readonly label: string;
}
interface Entry {
  readonly stableId: string;
  readonly question: string;
  readonly subject: Mention;
  readonly related: readonly Mention[];
  readonly note: string;
}
export interface Board {
  readonly id: string;
  readonly entries: readonly Entry[];
  readonly invalid: boolean;
}

type BoardMessage = Pick<
  OrchestrationV2ConversationMessage,
  "id" | "role" | "text" | "streaming" | "senderThreadId" | "runId" | "linkedSender" | "createdBy"
>;
type BoardRun = Pick<OrchestrationV2Run, "id" | "status">;

// Keep a stable decision ID and its human-readable question outside the link. Stock T3
// substitutes the target's title for Markdown link labels, including after a rename.
function parseBoard(message: BoardMessage, environmentId: EnvironmentId): Board | null {
  const lines = message.text.trim().split(/\r?\n/).slice(1);
  const entries: Entry[] = [];
  const ids = new Set<string>();
  for (const line of lines) {
    if (!line.trim()) continue;
    const start = /^\d+[.)]\s+(?:\*\*)?([a-zA-Z][a-zA-Z0-9_-]{0,39})(?:\*\*)?\s+/.exec(line);
    const links: Mention[] = [];
    const plain = replaceThreadLinks(line.slice(start?.[0].length ?? 0), (link, label) => {
      const ref = threadLinkCandidates(link, environmentId)[0];
      if (!ref) return undefined;
      links.push({
        key: scopedThreadKey(ref),
        label: label ? threadLinkLabelText(label).trim() : "",
      });
      return "";
    }).trim();
    const prev = entries.at(-1);
    if (start && links[0] && plain) {
      const stableId = start[1]!;
      if (ids.has(stableId)) return null;
      ids.add(stableId);
      entries.push({
        stableId,
        question: plain,
        subject: links[0],
        related: links.slice(1),
        note: "",
      });
    } else if (!start && prev && /^\s/.test(line)) {
      entries[entries.length - 1] = {
        ...prev,
        related: [...prev.related, ...links],
        note: [prev.note, plain].filter(Boolean).join(" "),
      };
    } else return null;
  }
  return { id: message.id, entries, invalid: false };
}

// Read one designated conversation. A broken, unfinished or failed replacement may not
// drop items from the last valid list. The lead can also send a snapshot as a native relay.
export function latestBoard(
  messages: readonly BoardMessage[],
  environmentId: EnvironmentId,
  runs: readonly BoardRun[],
  leadId: string | null,
): Board | null {
  let invalid = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.streaming || !/^## Review[ \t]*\r?(?:\n|$)/i.test(m.text.trim())) continue;
    if (m.role === "assistant") {
      if (!runs.some((run) => run.id === m.runId && run.status === "completed")) continue;
    } else if (
      m.role !== "user" ||
      m.linkedSender ||
      (!(leadId && m.senderThreadId === leadId) && !(m.createdBy === "user" && !m.senderThreadId))
    )
      continue;
    const board = parseBoard(m, environmentId);
    if (board) return { ...board, invalid };
    invalid = true;
  }
  return null;
}

export interface Decision {
  readonly id: string;
  readonly token: string;
  readonly code: string;
  readonly question: string;
  readonly note: string;
  readonly target: Thread;
  readonly related: readonly { label: string; thread: Thread }[];
  readonly viaLead: boolean;
}

export function readDecisions(
  team: Team,
  board: Board | null | undefined,
  driverFor?: (thread: Thread) => string | undefined,
) {
  const roster = new Map([team.lead, ...team.agents].map((t) => [shellKey(t), t]));
  let invalid = board?.invalid ?? false;
  const decisions: Decision[] = [];
  for (const item of board?.entries ?? []) {
    const subject = roster.get(item.subject.key);
    if (!subject) invalid = true;
    const viaLead =
      !subject ||
      subject === team.lead ||
      item.related.length > 0 ||
      /grok|^xai\b/i.test(subject.modelSelection.model) ||
      /^(xai|grok|cursor)(?:$|[.:_-])/i.test(
        driverFor?.(subject) ?? subject.modelSelection.instanceId,
      );
    const support =
      viaLead && subject && subject !== team.lead
        ? [{ key: item.subject.key, label: subject.title }, ...item.related]
        : item.related;
    const token = `${team.review.id}/${item.stableId}`;
    decisions.push({
      id: JSON.stringify([team.config.review, item.stableId]),
      token,
      code: item.stableId,
      question: item.question,
      note: item.note,
      viaLead,
      target: viaLead || !subject ? team.lead : subject,
      related: support.flatMap(({ key, label }, index) => {
        if (support.findIndex((s) => s.key === key) !== index) return [];
        const thread = roster.get(key);
        if (!thread) invalid = true;
        return thread ? [{ thread, label: label || thread.title }] : [];
      }),
    });
  }
  return { decisions, invalid };
}

export function nextDecision(items: readonly Decision[], id: string, closed: readonly string[]) {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  return (
    [...items.slice(index + 1), ...items.slice(0, index)].find(
      (item) => !closed.includes(item.id),
    ) ?? null
  );
}

// A stand-in for a typed end-of-run signal. Never infer resolution from sentiment,
// a completed run, an acknowledgement with extra content or a receipt for another item.
type Reply = Pick<
  OrchestrationV2ConversationMessage,
  | "id"
  | "role"
  | "text"
  | "runId"
  | "streaming"
  | "attachments"
  | "senderThreadId"
  | "linkedSender"
  | "scheduledTaskId"
  | "createdBy"
>;
export function hasReceipt(
  messages: readonly Reply[],
  run: Pick<OrchestrationV2Run, "id" | "status" | "userMessageId"> | undefined,
  token: string,
  localMessageId: string | undefined,
) {
  if (!localMessageId || !run || run.status !== "completed" || run.userMessageId !== localMessageId)
    return false;
  const last = messages.at(-1);
  const user = messages.at(-2);
  if (
    !last ||
    last.role !== "assistant" ||
    last.runId !== run.id ||
    last.streaming ||
    last.attachments.length ||
    last.text.trim() !== `Review complete · ${token}`
  )
    return false;
  return (
    !!user &&
    user.id === localMessageId &&
    user.runId === run.id &&
    user.role === "user" &&
    user.createdBy === "user" &&
    !user.senderThreadId &&
    !user.linkedSender &&
    !user.scheduledTaskId
  );
}
