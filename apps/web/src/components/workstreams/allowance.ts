import {
  collectLimitAccounts,
  planUsageWindows,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";

export const buckets = ["Claude", "Astra", "Grok", "Other"] as const;
const [claude, astra, grok, other] = buckets;
export type Bucket = (typeof buckets)[number];
export type Reading = {
  readonly key: string;
  readonly accountKey: string;
  readonly bucket: Bucket;
  readonly driver: string;
  readonly machine: string;
  readonly account: string;
  readonly window: ServerProviderUsageWindow;
  readonly checkedAt: string;
  readonly connected: boolean;
};

function bucketFor(driver: string, window: ServerProviderUsageWindow): Bucket {
  if (driver === "claudeAgent" || driver === "anthropic") return claude;
  // The release calls its Grok Build driver "cursor". Older snapshots use "grok".
  if (driver === "cursor" || driver === "grok" || driver === "xai") return grok;
  if (driver === "codex") {
    // A model-specific allowance for another Codex model cannot constrain Astra.
    return !window.modelIds?.length || window.modelIds.some((id) => /astra/i.test(id))
      ? astra
      : other;
  }
  return other;
}

// Keep two reports from the same account on different machines distinct. Read cached
// server snapshots only. This component never starts probes or requests sign-in.
export function allowanceReadings(
  entries: LimitPresentations,
  offline: ReadonlySet<string> = new Set(),
) {
  const result: Reading[] = [];
  for (const [id, entry] of entries) {
    const machine = entry.entry.target.label;
    const connected = !offline.has(id);
    const config = entry.serverConfig;
    if (!config) continue;
    const add = (
      group: string,
      driver: string,
      account: string,
      checkedAt: string,
      windows: readonly ServerProviderUsageWindow[],
    ) => {
      const plan = planUsageWindows(driver, windows);
      const extraSpend =
        driver === "claudeAgent" && plan.some((w) => w.id === "five_hour" || w.id === "seven_day");
      for (const w of plan) {
        if (extraSpend && w.id === "monthly_spend") continue;
        result.push({
          key: JSON.stringify([id, group, w.id]),
          accountKey: JSON.stringify([id, group]),
          bucket: bucketFor(driver, w),
          driver,
          machine,
          account,
          window: w,
          checkedAt,
          connected,
        });
      }
    };
    const accounts = collectLimitAccounts(new Map([[id, entry]]));
    for (const a of accounts) {
      add(
        a.key,
        a.driver,
        a.displayName || a.sourceLabel || a.plan || a.driver,
        a.limits.checkedAt,
        a.limits.windows,
      );
    }
    // HTTP sources can supply their own windows even for drivers without native limits.
    for (const source of config.usageLimitSources ?? []) {
      if (source.kind !== "http" || source.error) continue;
      for (const a of source.quotaAccounts ?? []) {
        const driver =
          config.providers.find((p) => p.instanceId === a.providerInstanceId)?.driver ??
          a.providerInstanceId ??
          "";
        add(JSON.stringify([source.id, a.id]), driver, a.label, source.checkedAt, a.windows);
      }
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
    !reading.connected ||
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

const windowOrder = { session: 0, weekly: 1, monthly: 2, other: 3 };

export function allowanceSummary(readings: readonly Reading[], now: number) {
  return buckets.map((bucket) => {
    const rows = readings
      .filter((r) => r.bucket === bucket)
      .map((r) => ({ ...r, left: availableAt(r, now) }))
      .sort(
        (a, b) =>
          a.machine.localeCompare(b.machine) ||
          a.account.localeCompare(b.account) ||
          a.accountKey.localeCompare(b.accountKey) ||
          windowOrder[a.window.kind] - windowOrder[b.window.kind] ||
          a.key.localeCompare(b.key),
      );
    const valid = rows.flatMap((r) => (r.left === null ? [] : [r.left]));
    return {
      bucket,
      rows,
      minimum: valid.length ? Math.min(...valid) : null,
      partial: valid.length > 0 && valid.length !== rows.length,
    };
  });
}

export function formatRemaining(n: number | null) {
  if (n === null) return "–";
  if (n > 0 && n < 1) return "<1%";
  return `${Math.floor(n + 1e-8)}%`;
}
