import {
  collectLimitAccounts,
  collectLimitPools,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";

// Separate before deduplication. Two computers may report the same subscription at different times.
// Use immutable identities for ties, never the balance, reset date, fetch order or connection time.
export function machineLimits(presentations: LimitPresentations, now: number) {
  return [...presentations]
    .sort(
      ([id, a], [otherId, b]) =>
        a.entry.target.label.localeCompare(b.entry.target.label) || id.localeCompare(otherId),
    )
    .map(([id, presentation]) => {
      const local = new Map([[id, presentation]]);
      const accounts = [...collectLimitAccounts(local)].sort(
        (a, b) =>
          a.driver.localeCompare(b.driver) ||
          (a.displayName ?? a.email ?? a.key).localeCompare(b.displayName ?? b.email ?? b.key) ||
          a.key.localeCompare(b.key),
      );
      // The stock single-account renderer already handles pace, expired windows and reset credits.
      return {
        id,
        label: presentation.entry.target.label,
        local,
        pools: accounts.flatMap((account) => collectLimitPools([account], now)),
      };
    });
}
