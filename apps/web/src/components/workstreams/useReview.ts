import { useAtomValue } from "@effect/atom-react";
import { environmentPresentations } from "~/state/presentation";
import { createEnvironmentQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import { request } from "@t3tools/client-runtime/rpc";
import type { ThreadId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useEnvironmentQuery } from "~/state/query";
import { useClosedDecisions } from "./preferences";
import { latestBoard, readDecisions, type Team } from "./review";

const boardQuery = createEnvironmentQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:orchestration:swarm-review",
  staleTimeMs: 60_000,
  idleTtlMs: 60_000,
  execute: (input: {
    threadId: ThreadId;
    scope: EnvironmentId;
    leadId: string | null;
    revision: string;
  }) =>
    Effect.map(
      request(ORCHESTRATION_V2_WS_METHODS.getThreadProjection, {
        threadId: input.threadId,
        fields: ["messages", "runs"],
        acceptPrunedOffWindowMessages: true,
        omitCheckpointFiles: true,
      }),
      ({ messages, runs }) => latestBoard(messages, input.scope, runs, input.leadId),
    ),
});
export function useReview(team: Team) {
  const { review } = team;
  const run = review.latestRun;
  const { data } = useEnvironmentQuery(
    boardQuery({
      environmentId: review.environmentId,
      input: {
        threadId: review.id,
        scope: review.environmentId,
        leadId: team.lead.environmentId === review.environmentId ? team.lead.id : null,
        revision: `${run?.runId} ${run?.status} ${run?.completedAt}`,
      },
    }),
  );
  const [closed, setClosed] = useClosedDecisions();
  // Use T3's driver even when a Grok instance has a personal name and an "auto" model.
  const providers = useAtomValue(environmentPresentations.providersByEnvironmentAtom);
  const { decisions, invalid } = readDecisions(
    team,
    data,
    (t) =>
      providers
        .get(t.environmentId)
        ?.find(
          (p) => p.instanceId === (t.runtime?.providerInstanceId ?? t.modelSelection.instanceId),
        )?.driver,
  );
  const remaining = decisions.filter((d) => !closed.includes(d.id));
  return { remaining, decisions, closed, setClosed, unavailable: !data || invalid };
}

// T3 releases a held queue on a user send. Recheck when each preview opens.
const leadHolds = createEnvironmentQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:orchestration:review-queue-holds",
  staleTimeMs: 0,
  idleTtlMs: 2000,
  execute: (input: { threadId: ThreadId; ticket: string }) =>
    Effect.map(
      request(ORCHESTRATION_V2_WS_METHODS.getThreadProjection, {
        threadId: input.threadId,
        fields: ["runs"],
        omitCheckpointFiles: true,
      }),
      ({ runs }) => runs.some((r) => r.queueHeld && r.status === "queued"),
    ),
});
export function useLeadHolds(lead: Team["lead"], ticket: string) {
  return useEnvironmentQuery(
    ticket
      ? leadHolds({ environmentId: lead.environmentId, input: { threadId: lead.id, ticket } })
      : null,
  ).data;
}
