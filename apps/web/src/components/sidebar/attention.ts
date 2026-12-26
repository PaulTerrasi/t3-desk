import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import {
  hasUnseenCompletion,
  resolveThreadRequest,
  resolveThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

export function attentionReason(thread: Thread) {
  const request = resolveThreadRequest(thread);
  if (request === "approval") {
    switch (thread.source.pendingRuntimeRequest?.kind) {
      case "file-change":
        return "edit";
      case "file-read":
        return "read";
      case "command":
        return "command";
      default:
        return "approval";
    }
  }
  if (request) return request;
  const status = resolveThreadListStatus(thread);
  if (status === "limited") {
    const recovery = thread.limitRecovery;
    if (recovery?.autoResume && recovery.runId === thread.latestRun?.runId) return null;
    return "limit";
  }
  if (status === "failed") {
    switch (thread.runtime?.lastErrorClass) {
      case "transport_error":
        return "connection";
      case "permission_error":
        return "permission";
      case "provider_error":
        return "provider";
      default:
        return "failed";
    }
  }
  if (status !== "ready") return null;
  if (thread.latestRun?.status === "interrupted" && thread.source.latestRunStopRequested !== true)
    return "interrupted";
  if (thread.hasActionableProposedPlan && thread.interactionMode === "plan") return "plan";
  return null;
}

export type AttentionReason = NonNullable<ReturnType<typeof attentionReason>>;
export type InboxSection = "needs" | "replies" | "pins" | "current";

const recovery = new Set<AttentionReason>([
  "limit",
  "connection",
  "permission",
  "provider",
  "failed",
  "interrupted",
]);

// Only presentation changes. Key bindings, row actions and the full list share the same scoped IDs.
export function buildInbox(
  threads: readonly Thread[],
  visits: Readonly<Record<string, string>>,
  route: string | null,
  reading: { readonly key: string; readonly runId: string } | null = null,
) {
  const asks: string[] = [];
  const stopped: string[] = [];
  const replies: string[] = [];
  const pins: string[] = [];
  const current: string[] = [];
  const dates = new Map<string, string>();
  for (const thread of threads) {
    const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    const reason = attentionReason(thread);
    const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visits[key]);
    if (reason) {
      (recovery.has(reason) ? stopped : asks).push(key);
    } else if (
      thread.latestRun?.status === "completed" &&
      resolveThreadListStatus(thread) === "ready" &&
      ((key === route && reading?.key === key && reading.runId === thread.latestRun.runId) ||
        hasUnseenCompletion({ latestRun: thread.latestRun, source: thread.source, lastVisitedAt }))
    ) {
      replies.push(key);
    } else if (thread.pinnedAt != null) {
      pins.push(key);
    } else if (key === route) {
      current.push(key);
    } else continue;
    dates.set(
      key,
      thread.latestRun?.completedAt ?? thread.latestRun?.startedAt ?? thread.createdAt,
    );
  }
  const newest = (a: string, b: string) => (dates.get(b) ?? "").localeCompare(dates.get(a) ?? "");
  const needs = asks.sort(newest).concat(stopped.sort(newest));
  const sections: Record<InboxSection, string[]> = {
    needs,
    replies: replies.sort(newest),
    pins,
    current,
  };
  const rows = new Map<string, InboxSection>();
  for (const section of ["needs", "replies", "pins", "current"] as const)
    for (const key of sections[section]) rows.set(key, section);
  return { sections, rows };
}

export function shortModel(label: string) {
  return label.replace(/^Claude /i, "").replace(/^GPT[- ](\d+\.\d+)[- ]Astra$/i, "Astra $1");
}
