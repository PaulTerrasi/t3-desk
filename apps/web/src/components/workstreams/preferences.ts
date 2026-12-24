import * as Schema from "effect/Schema";
import { useLocalStorage } from "~/hooks/useLocalStorage";

// These are this desktop's choices. Membership, thread text and pins belong to T3.
const SwarmSchema = Schema.Struct({
  groupId: Schema.String,
  name: Schema.String,
  review: Schema.String,
  lead: Schema.String,
  agents: Schema.Array(Schema.String),
});
export type Swarm = typeof SwarmSchema.Type;
const Preferences = Schema.Struct({
  swarms: Schema.Array(SwarmSchema),
  skills: Schema.Array(Schema.Struct({ groupId: Schema.String, name: Schema.String })),
  home: Schema.String,
  tracker: Schema.String,
});
export type WorkstreamPreferences = typeof Preferences.Type;
const empty: WorkstreamPreferences = { swarms: [], skills: [], home: "", tracker: "" };
export const useWorkstreams = () =>
  useLocalStorage("t3code:desk:workstreams:v2", empty, Preferences);

const ids = Schema.Array(Schema.String);
const none: readonly string[] = [];
export const useExpandedAgents = () => useLocalStorage("t3code:desk:agents:v2", none, ids);
export const useCollapsedSwarms = () =>
  useLocalStorage("t3code:desk:collapsed-swarms:v1", none, ids);
// Only opaque decision identities are saved here, never the contents of the conversations.
export const useClosedDecisions = () => useLocalStorage("t3code:desk:closed:v2", none, ids);
export function toggleId(previous: readonly string[], key: string) {
  return previous.includes(key) ? previous.filter((k) => k !== key) : [...previous, key];
}

export function localPageUrl(value: string) {
  try {
    const u = new URL(value.trim());
    if (
      (u.protocol !== "http:" && u.protocol !== "https:") ||
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}

// A frame that shares our origin could remove its own sandbox with both permissions.
export function localPageSandbox(value: string, parentOrigin: string) {
  const url = localPageUrl(value);
  return url && new URL(url).origin !== parentOrigin
    ? "allow-scripts allow-same-origin"
    : "allow-scripts";
}

export const useAutomaticReview = () =>
  useLocalStorage("t3code:desk:auto-review:v2", false, Schema.Boolean);

const deliveries = Schema.Array(
  Schema.Struct({ key: Schema.String, messageId: Schema.String, confirmed: Schema.Boolean }),
);
const noDeliveries: typeof deliveries.Type = [];
export const useDeliveries = () =>
  useLocalStorage("t3code:desk:delivered:v2", noDeliveries, deliveries);

// Kept local to each installation. This preference never changes T3's providers.
const limitProfile = Schema.Literals(["personal", "cursor"]);
const defaultLimits: typeof limitProfile.Type = "personal";
export const useLimitProfile = () =>
  useLocalStorage("t3code:desk:limit-profile:v1", defaultLimits, limitProfile);
