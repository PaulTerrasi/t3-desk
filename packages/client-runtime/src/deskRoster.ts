import type { OrchestrationV2ConversationMessage } from "@t3tools/contracts/orchestrationV2";
import * as Schema from "effect/Schema";
import { scopedThreadKey, scopeThreadRef } from "./environment/scoped.ts";
import type { EnvironmentThreadShell as Thread } from "./state/models.ts";

type Message = Pick<
  OrchestrationV2ConversationMessage,
  "role" | "createdBy" | "creationSource" | "senderThreadId" | "linkedSender" | "streaming" | "text"
>;
const workers = Schema.is(Schema.Array(Schema.String));

// A launch carries the caller's identity. A later relay cannot appoint itself.
export function registrations(messages: readonly Message[]) {
  const opening = messages.find((m) => m.role === "user");
  let owner: string | undefined;
  const changes: { lead: string; agents: readonly string[] | null }[] = [];
  for (const m of messages) {
    if (m.role !== "user" || m.streaming || m.linkedSender) continue;
    const text = m.text.trim();
    if (
      m.createdBy === "user" &&
      !m.senderThreadId &&
      (m.creationSource === "web" || m.creationSource === "mobile")
    ) {
      const match = /^## Swarm lead\s+(\S+)$/.exec(text);
      if (match) {
        owner = match[1];
        changes.length = 0;
      }
      continue;
    }
    if (m.createdBy !== "agent" || m.creationSource !== "mcp" || !m.senderThreadId) continue;
    if (m === opening) owner = m.senderThreadId;
    if (m.senderThreadId !== owner) continue;
    if (text === "## Dissolve swarm") {
      changes.push({ lead: owner, agents: null });
      continue;
    }
    const body = /^## Swarm\r?\n([^\r\n]+)$/.exec(text)?.[1];
    if (!body) continue;
    try {
      const agents: unknown = JSON.parse(body);
      if (workers(agents)) changes.push({ lead: owner, agents });
    } catch {
      continue;
    }
  }
  return changes;
}

export function resolveRoster(
  review: Thread,
  name: string,
  shells: readonly Thread[],
  changes: ReturnType<typeof registrations>,
) {
  const groupId = review.group?.id;
  if (!groupId) return null;
  const members = new Map<string, string>();
  for (const t of shells) {
    if (t.environmentId === review.environmentId && t.group?.id === groupId && !t.archivedAt)
      members.set(t.id, scopedThreadKey(scopeThreadRef(t.environmentId, t.id)));
  }
  for (let i = changes.length - 1; i >= 0; i--) {
    const { lead, agents } = changes[i]!;
    if (!agents) return null;
    const ids = [review.id, lead, ...agents];
    if (new Set(ids).size !== ids.length || !ids.every((id) => members.has(id))) continue;
    return {
      name,
      groupId,
      review: scopedThreadKey(scopeThreadRef(review.environmentId, review.id)),
      lead: members.get(lead)!,
      agents: agents.map((id) => members.get(id)!),
    };
  }
  return null;
}
