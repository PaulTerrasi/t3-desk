import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { shellKey, type Team } from "./review";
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

type Changes = ReturnType<typeof registrations>;

// A refresh changes the revision, never the identity of the queue. Do not carry
// membership across a move to another project, group or environment.
export function rosterKey(review: Team["review"]) {
  return JSON.stringify([shellKey(review), review.projectId, review.group?.id]);
}

const confirmed = Atom.make((get) => {
  const previous = Option.getOrNull(get.self<Map<string, Changes>>());
  const next = new Map<string, Changes>();
  const shells = get(environmentThreadShells.quietThreadShellsAtom);
  for (const review of shells) {
    if (
      !review.title.startsWith("Review · ") ||
      !review.group ||
      review.archivedAt ||
      review.lineage.parentThreadId
    )
      continue;
    const key = rosterKey(review);
    const result = get(
      rosterQuery({
        environmentId: review.environmentId,
        input: { threadId: review.id, revision: review.latestUserMessageAt },
      }),
    );
    const changes = AsyncResult.getOrElse(result, () => previous?.get(key));
    if (changes) next.set(key, changes);
  }
  return next;
});

export function useConfirmedDissolution(
  key: string | undefined,
  lead: string | undefined,
  reviewKey: string | undefined,
) {
  const changes = useAtomValue(confirmed);
  const [prefs] = useWorkstreams();
  const last = key ? changes.get(key)?.at(-1) : undefined;
  return (
    last?.agents === null && last.lead === lead && !prefs.swarms.some((s) => s.review === reviewKey)
  );
}

const registered = Atom.make((get) => {
  const snapshots = get(confirmed);
  const shells = get(environmentThreadShells.quietThreadShellsAtom);
  const result: Swarm[] = [];
  const reviews = shells.filter((t) => t.title.startsWith("Review · "));
  // A newer queue cannot take an older queue’s members by moving up the sidebar.
  reviews.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  for (const review of reviews) {
    if (!review.group || review.archivedAt || review.lineage.parentThreadId) continue;
    const name = /^Review · (.+)$/.exec(review.title)?.[1]?.trim();
    if (!name) continue;
    const changes = snapshots.get(rosterKey(review));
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
