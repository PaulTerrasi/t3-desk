import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import {
  resolveThreadRequest,
  resolveThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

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

export function shortModel(label: string) {
  return label.replace(/^Claude /i, "").replace(/^GPT[- ](\d+\.\d+)[- ]Astra$/i, "Astra $1");
}
