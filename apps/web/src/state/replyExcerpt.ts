import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";

type Message = Pick<
  OrchestrationV2ThreadProjection["messages"][number],
  "role" | "runId" | "streaming" | "text"
>;

// Prefer the agent's own closing question without inferring that a reply is required.
export function replyExcerpt(messages: readonly Message[], runId: string) {
  const reply = messages
    .findLast((m) => m.role === "assistant" && m.runId === runId && !m.streaming)
    ?.text.trim();
  if (!reply) return null;
  const text = reply
    .replace(/\*\*|__/g, "")
    .replaceAll("\u0060", "")
    .trim();
  const last = text.slice(text.lastIndexOf("\n") + 1).trim();
  return (last.endsWith("?") ? last : text).slice(0, 240);
}
