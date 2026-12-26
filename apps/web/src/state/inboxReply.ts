import type { ThreadId, RunId } from "@t3tools/contracts/baseSchemas";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { request } from "@t3tools/client-runtime/rpc";
import { createEnvironmentQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import * as Effect from "effect/Effect";
import { connectionAtomRuntime } from "../connection/runtime";
import { replyExcerpt } from "./replyExcerpt";

// Only the first three visible new replies opt in. Shells omit message bodies.
// Use one bounded read, retaining just the excerpt, without a live detail subscription.
export const inboxReply = createEnvironmentQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:orchestration:inbox-reply",
  staleTimeMs: 60_000,
  idleTtlMs: 60_000,
  execute: (input: { readonly threadId: ThreadId; readonly runId: RunId }) =>
    Effect.map(
      request(ORCHESTRATION_V2_WS_METHODS.getThreadProjection, {
        threadId: input.threadId,
        fields: ["messages"],
        acceptPrunedOffWindowMessages: true,
        omitCheckpointFiles: true,
      }),
      ({ messages }) => replyExcerpt(messages, input.runId),
    ),
});
