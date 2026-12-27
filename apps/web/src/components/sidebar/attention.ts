import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import {
  resolveThreadRequest,
  resolveThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

export function attentionReason(thread: Thread) {
  const request = resolveThreadRequest(thread);
  if (
    request === "input" &&
    thread.source.pendingRuntimeRequest?.kind === "user_input" &&
    thread.source.pendingRuntimeRequest.userOnly
  )
    return "private";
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
    const reset = thread.runtime?.usageLimitResetAt;
    if (
      recovery?.autoResume &&
      recovery.runId === thread.latestRun?.runId &&
      reset &&
      reset === recovery.resetAt &&
      thread.latestRun.completedAt &&
      Date.parse(reset) > Date.parse(thread.latestRun.completedAt) &&
      thread.settledOverride !== "settled"
    )
      return null;
    return "limit";
  }
  if (status === "failed") {
    // Prefer structured provider codes. ACP's standardized message covers older servers.
    if (
      /^(?:-32000|401|unauthenticated|authentication_required|login_required|auth_required|token_expired|verification_required)$/i.test(
        thread.runtime?.lastErrorCode ?? "",
      ) ||
      thread.runtime?.lastError?.startsWith("The provider needs you to sign in.")
    )
      return "signin";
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

// Explicit waits for intervention count. Background work and ordinary discussion do not.
export function quickReason(thread: Thread) {
  const reason = attentionReason(thread);
  return reason === "plan" || reason === "input" || reason === "request" ? null : reason;
}
