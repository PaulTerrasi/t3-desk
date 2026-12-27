import { useAtomValue } from "@effect/atom-react";
import { request } from "@t3tools/client-runtime/rpc";
import { createEnvironmentQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import { registrations, resolveRoster } from "@t3tools/client-runtime/desk-roster";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Equal from "effect/Equal";
import { connectionAtomRuntime } from "~/connection/runtime";
import { environmentThreadShells } from "~/state/threads";
import { useWorkstreams, type Swarm } from "./preferences";

const rosterQuery = createEnvironmentQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:orchestration:desk-roster",
  staleTimeMs: 60_000,
  idleTtlMs: 60_000,
  execute: (input: { threadId: ThreadId; revision: string | null }) =>
    Effect.map(
      request(ORCHESTRATION_V2_WS_METHODS.getThreadProjection, {
        threadId: input.threadId,
        fields: ["messages"],
        omitCheckpointFiles: true,
      }),
      ({ messages }) => registrations(messages),
    ),
});

const registered = Atom.make((get) => {
  const shells = get(environmentThreadShells.quietThreadShellsAtom);
  const result: Swarm[] = [];
  const reviews = shells.filter((t) => t.title.startsWith("Review · "));
  // A newer queue cannot take an older queue’s members by moving up the sidebar.
  reviews.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  for (const review of reviews) {
    if (!review.group || review.archivedAt || review.lineage.parentThreadId) continue;
    const name = /^Review · (.+)$/.exec(review.title)?.[1]?.trim();
    if (!name) continue;
    const changes = AsyncResult.getOrElse(
      get(
        rosterQuery({
          environmentId: review.environmentId,
          input: { threadId: review.id, revision: review.latestUserMessageAt },
        }),
      ),
      () => null,
    );
    if (!changes) continue;
    const roster = resolveRoster(review, name, shells, changes);
    if (roster) result.push(roster);
  }
  return result;
}).pipe(Atom.withEquality(Equal.equals));

export function useSwarms() {
  const [prefs] = useWorkstreams();
  const automatic = useAtomValue(registered);
  if (!automatic.length) return prefs.swarms;
  const result = [...prefs.swarms];
  const taken = new Set(result.flatMap((s) => [s.review, s.lead, ...s.agents]));
  for (const roster of automatic) {
    const keys = [roster.review, roster.lead, ...roster.agents];
    if (keys.some((k) => taken.has(k))) continue;
    result.push(roster);
    for (const key of keys) taken.add(key);
  }
  return result;
}
