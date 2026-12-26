import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import {
  collectLimitAccounts,
  planUsageWindows,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";

const [claude, astra, antigravity, grok, other] = [
  "Claude",
  "Astra",
  "Antigravity",
  "Grok",
  "Other",
] as const;
const personal = [claude, astra, antigravity] as const;
const cursor = [claude, astra, grok, other] as const;
type Bucket = (typeof personal | typeof cursor)[number];
type Reading = {
  readonly key: string;
  readonly accountKey: string;
  readonly bucket: Bucket;
  readonly window: ServerProviderUsageWindow;
  readonly checkedAt: string;
};

// "Other" means Cursor's third-party models. It is never a catch-all.
function bucketFor(driver: string, window: ServerProviderUsageWindow): Bucket | null {
  switch (driver) {
    case "claudeAgent":
    case "anthropic":
      return claude;
    case "cursor":
      if (window.id === "apiPercentUsed") return other;
      if (window.id === "autoPercentUsed") return grok;
      // A legacy overall balance can't be divided into two allowances.
      return null;
    case "grok":
    case "xai":
      return grok;
    case "antigravity":
      return antigravity;
    case "codex":
      return !window.modelIds?.length || window.modelIds.some((id) => /astra/i.test(id))
        ? astra
        : null;
    default:
      return null;
  }
}

// Restrict the source before T3 merges duplicate reports. Never query a provider here.
export function localReadings(
  entries: LimitPresentations,
  host: EnvironmentId | null,
  connected: boolean,
) {
  if (host === null || !connected) return [];
  const entry = entries.get(host);
  const config = entry?.serverConfig;
  if (!entry || !config) return [];
  const result: Reading[] = [];
  const add = (
    accountKey: string,
    driver: string,
    checkedAt: string,
    windows: readonly ServerProviderUsageWindow[],
  ) => {
    const plan = planUsageWindows(driver, windows);
    const hasClaudePlan =
      driver === "claudeAgent" && plan.some((w) => w.id === "five_hour" || w.id === "seven_day");
    for (const w of plan) {
      if (hasClaudePlan && w.id === "monthly_spend") continue;
      const bucket = bucketFor(driver, w);
      if (bucket)
        result.push({
          key: JSON.stringify([accountKey, w.id]),
          accountKey,
          bucket,
          window: w,
          checkedAt,
        });
    }
  };
  for (const a of collectLimitAccounts(new Map([[host, entry]]))) {
    add(a.key, a.driver, a.limits.checkedAt, a.limits.windows);
  }
  for (const source of config.usageLimitSources ?? []) {
    if (source.kind !== "http" || source.error) continue;
    for (const a of source.quotaAccounts ?? []) {
      const driver =
        config.providers.find((p) => p.instanceId === a.providerInstanceId)?.driver ??
        a.providerInstanceId ??
        "";
      add(JSON.stringify([source.id, a.id]), driver, source.checkedAt, a.windows);
    }
  }
  return result;
}

export function availableAt(reading: Reading, now: number) {
  const checked = Date.parse(reading.checkedAt);
  const { usedPercent, resetsAt } = reading.window;
  const age = now - checked;
  // A passed reset is unknown until observed again. Don't infer a full allowance.
  if (
    !Number.isFinite(age) ||
    age > 30 * 60000 ||
    age < -2 * 60000 ||
    !Number.isFinite(usedPercent) ||
    usedPercent < 0 ||
    usedPercent > 100 ||
    (resetsAt !== undefined && !(Date.parse(resetsAt) > Math.max(now, checked)))
  )
    return null;
  return 100 - usedPercent;
}

// An Antigravity plan can report two independent session/week pairs.
function familyOf(r: Reading) {
  if (r.bucket !== antigravity) return null;
  if (r.window.id.startsWith("3p-")) return "3p";
  if (r.window.id.startsWith("gemini-")) return "gemini";
  return null;
}

const windowOrder = { session: 0, weekly: 1, monthly: 2, other: 3 };
export function allowanceSummary(
  readings: readonly Reading[],
  now: number,
  profile: "personal" | "cursor" = "personal",
) {
  const buckets: readonly Bucket[] = profile === "cursor" ? cursor : personal;
  return buckets.map((bucket) => {
    const candidates = readings
      .filter((r) => r.bucket === bucket)
      .map((r) => ({ ...r, left: availableAt(r, now) }))
      .sort(
        (a, b) =>
          (a.left ?? Infinity) - (b.left ?? Infinity) ||
          a.accountKey.localeCompare(b.accountKey) ||
          Number(familyOf(a) === "3p") - Number(familyOf(b) === "3p"),
      );
    // The popover only explains the number shown in the strip.
    const limiting = candidates[0];
    const family = limiting ? familyOf(limiting) : null;
    const rows = limiting
      ? candidates
          .filter((r) => r.accountKey === limiting.accountKey && familyOf(r) === family)
          .sort(
            (a, b) =>
              windowOrder[a.window.kind] - windowOrder[b.window.kind] || a.key.localeCompare(b.key),
          )
      : [];
    return { bucket, rows, family, minimum: limiting?.left ?? null };
  });
}

function displayedPercent(n: number) {
  return Math.floor(n + 1e-8);
}

export function urgency(n: number | null) {
  if (n === null) return "unknown";
  const displayed = displayedPercent(n);
  return displayed <= 10 ? "critical" : displayed <= 20 ? "low" : "normal";
}

export function resetDistance(resetsAt: string | undefined, now: number) {
  if (!resetsAt) return null;
  const minutes = Math.ceil((Date.parse(resetsAt) - now) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  return hours % 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${Math.floor(hours / 24)}d`;
}

export function formatRemaining(n: number | null) {
  if (n === null) return "–";
  if (n > 0 && n < 1) return "<1%";
  return `${displayedPercent(n)}%`;
}
