import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import type {
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshot,
} from "@t3tools/contracts/providerUsageLimits";
import { describe, expect, it } from "vite-plus/test";
import {
  liveCredits,
  localReadings,
  allowanceSummary,
  availableAt,
  formatRemaining,
  resetDistance,
  urgency,
} from "./allowance";

const stamp = "2026-12-24T10:00:00Z";
const now = Date.parse(stamp);
const windowOf = (
  id: string,
  usedPercent: number,
  modelIds?: string[],
): ServerProviderUsageWindow => ({
  id,
  kind: id === "secondary" ? "weekly" : "session",
  label: id,
  usedPercent,
  ...(modelIds ? { modelIds } : {}),
});
function environment(machine: string, driver: string, windows: ServerProviderUsageWindow[]) {
  const source: UsageLimitSourceSnapshot = {
    id: UsageLimitSourceId.make("quota"),
    kind: "cliproxy",
    label: "Example",
    checkedAt: stamp,
    accounts: [
      {
        id: "demo",
        driver: ProviderDriverKind.make(driver),
        usageLimits: { checkedAt: stamp, windows },
      },
    ],
  };
  return [
    EnvironmentId.make(machine),
    {
      entry: { target: { label: machine } },
      serverConfig: { providers: [], usageLimitSources: [source] },
    },
  ] as const;
}
function readOne(driver: string, windows: ServerProviderUsageWindow[]) {
  const entry = environment("Studio", driver, windows);
  return localReadings(new Map([entry]), entry[0], true);
}
describe("remaining limits in the desktop sidebar", () => {
  it("uses only this Mac, independently of display order, and never falls back to a remote", () => {
    const one = environment("Studio", "codex", [
      windowOf("secondary", 13),
      windowOf("primary", 20),
    ]);
    const two = environment("Orchard", "codex", [
      windowOf("primary", 88),
      windowOf("secondary", 66),
    ]);
    const entries = new Map([one, two]);
    const read = localReadings(entries, one[0], true);
    const summary = allowanceSummary(read, now);
    expect(summary.map((s) => s.bucket)).toEqual(["Claude", "Codex", "Antigravity"]);
    expect(summary.map((s) => s.minimum)).toEqual([null, 80, null]);
    expect(summary[1]!.rows.map((r) => r.window.id)).toEqual(["primary", "secondary"]);
    expect(localReadings(new Map([two, one]), one[0], true)).toEqual(read);
    expect(localReadings(entries, one[0], false)).toEqual([]);
    expect(localReadings(entries, null, true)).toEqual([]);
    expect(localReadings(new Map([two]), one[0], true)).toEqual([]);
  });
  it("opens only the subscription behind the lowest available window", () => {
    const active = readOne("codex", [windowOf("secondary", 85), windowOf("primary", 40)]);
    const backup = active.map((r) => ({
      ...r,
      accountKey: "extra",
      key: "extra-" + r.window.id,
      window: { ...r.window, usedPercent: 16 },
    }));
    const expected = allowanceSummary(active, now)[1];
    expect(expected?.minimum).toBe(15);
    expect(expected?.ring?.initial).toBe("W");
    expect(expected?.rows[0]?.ring?.initial).toBe("S");
    const combined = allowanceSummary([...active, ...backup], now)[1]!;
    expect(combined.minimum).toEqual(expected?.minimum);
    expect(combined.ring).toEqual(expected?.ring);
    expect(combined.rows.map((r) => r.key)).toEqual(expected?.rows.map((r) => r.key));
    expect(combined.allRows.map((r) => r.ordinal)).toEqual([1, 1, 2, 2]);
    expect(allowanceSummary([...backup, ...active], now)[1]).toEqual(combined);
  });
  it("keeps Cursor's two pools separate and excludes other models from the personal strip", () => {
    const readings = [
      ...readOne("cursor", [
        windowOf("totalPercentUsed", 98),
        windowOf("autoPercentUsed", 35),
        windowOf("apiPercentUsed", 46),
      ]),
      ...readOne("antigravity", [windowOf("weekly", 50)]),
      ...readOne("claudeAgent", [windowOf("five_hour", 43), windowOf("monthly_spend", 100)]),
      ...readOne("codex", [
        windowOf("primary", 17),
        windowOf("individual", 100),
        windowOf("secondary", 4, ["gpt-6.3-astra"]),
        windowOf("other", 99, ["another"]),
      ]),
      ...readOne("opencode", [windowOf("primary", 100)]),
    ];
    expect(allowanceSummary(readings, now).map((s) => s.minimum)).toEqual([57, 83, 50]);
    const cursor = allowanceSummary(readings, now, "cursor");
    expect(cursor.map((s) => s.bucket)).toEqual(["Claude", "Codex", "Grok", "Other"]);
    expect(cursor.map((s) => s.minimum)).toEqual([57, 83, 65, 54]);
    expect(cursor.map((s) => s.rows.length)).toEqual([1, 2, 1, 1]);
    expect(
      allowanceSummary(readOne("cursor", [windowOf("totalPercentUsed", 70)]), now, "cursor").map(
        (s) => s.minimum,
      ),
    ).toEqual([null, null, null, null]);
    expect(
      allowanceSummary(readOne("cursor", [windowOf("apiPercentUsed", 100)]), now, "cursor").map(
        (s) => s.minimum,
      ),
    ).toEqual([null, null, null, 0]);
  });
  it("shows both Google families and uses the lowest limit in the sidebar, preferring Gemini on ties", () => {
    const pair = (family: string, session: number, week: number) => [
      windowOf(family + "-5h", session),
      { ...windowOf(family + "-weekly", week), kind: "weekly" as const },
    ];
    const run = (n: number) =>
      allowanceSummary(
        readOne("antigravity", [...pair("3p", 5, n), ...pair("gemini", 11, 40)]),
        now,
      )[2]!;
    expect(run(40).family).toBe("gemini");
    expect(run(0).family).toBe("gemini");
    expect(run(95).family).toBe("3p");
    expect(run(95).rows.map((r) => r.window.id)).toEqual([
      "gemini-5h",
      "gemini-weekly",
      "3p-5h",
      "3p-weekly",
    ]);
    expect(run(95).minimum).toBe(5);
    expect(run(95).allRows.map((r) => r.window.id)).toEqual([
      "gemini-5h",
      "gemini-weekly",
      "3p-5h",
      "3p-weekly",
    ]);
  });
  it("shows a single weekly Codex window when that is all T3 reports", () => {
    const [codex] = readOne("codex", [{ ...windowOf("primary", 82), kind: "weekly" }]);
    const summary = allowanceSummary([codex!], now)[1]!;
    expect(summary.minimum).toBe(18);
    expect(summary.rows.map((r) => r.window.kind)).toEqual(["weekly"]);
  });
  it("drains clockwise from noon independently of the elapsed window", () => {
    const window = {
      ...windowOf("primary", 25),
      windowDurationMins: 300,
      resetsAt: "2026-12-24T12:30:00Z",
    };
    const summary = (w: ServerProviderUsageWindow) =>
      allowanceSummary(readOne("codex", [w]), now)[1]!;
    expect(summary(window)).toMatchObject({
      minimum: 75,
      ring: { initial: "S", startDegrees: 90, tickDegrees: 180 },
    });
    expect(summary({ ...window, usedPercent: 100 })).toMatchObject({
      minimum: 0,
      ring: { startDegrees: 360, tickDegrees: 180 },
    });
    expect(summary({ ...windowOf("primary", 0), kind: "monthly" })).toMatchObject({
      minimum: 100,
      ring: { initial: "M", startDegrees: 0, tickDegrees: null },
    });
    expect(summary({ ...window, windowDurationMins: 0 }).ring?.tickDegrees).toBeNull();
    expect(summary({ ...windowOf("primary", 25), windowDurationMins: 300 })).toMatchObject({
      minimum: 75,
      ring: { tickDegrees: null },
    });
    expect(summary({ ...window, resetsAt: stamp }).ring).toBeNull();
    expect(allowanceSummary([], now)[1]?.ring).toBeNull();
  });
  it("keeps the warning and urgent thresholds distinct from missing readings", () => {
    expect([10.9, 20.9].map(urgency)).toEqual(["critical", "low"]);
    expect([null, 0, 1, 10, 11, 20, 21, 100].map(urgency)).toEqual([
      "unknown",
      "critical",
      "critical",
      "critical",
      "low",
      "low",
      "normal",
      "normal",
    ]);
  });
  it("budgets from remaining time only for fresh limits spanning more than a day", () => {
    const allowance = (days: number, kind: "weekly" | "session" | "monthly") => {
      const windows = [
        {
          ...windowOf("secondary", 40),
          kind,
          resetsAt: new Date(now + days * 86_400_000).toISOString(),
        },
      ];
      return allowanceSummary(readOne("codex", windows), now)[1]!.allRows[0]!;
    };
    expect(allowance(2.5, "weekly").daily).toBeCloseTo(24);
    expect(allowance(15, "monthly").daily).toBeCloseTo(4);
    expect(allowance(0.5, "weekly").daily).toBeNull();
    expect(allowance(2, "session").daily).toBeNull();
    expect(allowance(-1, "weekly")).toMatchObject({
      left: null,
      daily: null,
      ring: null,
      pace: null,
    });
    expect(liveCredits({ availableCount: 10, nextExpiresAt: stamp }, now)).toBeNull();
    expect(liveCredits({ availableCount: 10, nextExpiresAt: stamp }, now - 300_000)?.count).toBe(
      10,
    );
  });
  it("keeps reset labels compact and skips past or missing dates", () => {
    const later = (minutes: number) =>
      resetDistance(new Date(now + 60_000 * minutes).toISOString(), now);
    expect([0, 1, 55, 60, 101, 1440, 1510].map(later)).toEqual([
      null,
      "1m",
      "55m",
      "1h",
      "1h 41m",
      "1d",
      "1d 1h",
    ]);
    expect(resetDistance(undefined, now)).toBeNull();
    expect(resetDistance("invalid", now)).toBeNull();
  });
  it("includes HTTP quota snapshots in their own bucket and omits failed sources", () => {
    const [id, entry] = environment("Studio", "codex", []);
    const source: UsageLimitSourceSnapshot = {
      ...entry.serverConfig.usageLimitSources[0],
      kind: "http",
      accounts: [],
      quotaAccounts: [
        {
          id: "sample",
          label: "Sample",
          providerInstanceId: ProviderInstanceId.make("claudeAgent"),
          windows: [windowOf("week", 95)],
        },
      ],
    };
    const read = (s: UsageLimitSourceSnapshot) =>
      localReadings(
        new Map([[id, { ...entry, serverConfig: { providers: [], usageLimitSources: [s] } }]]),
        id,
        true,
      );
    expect(read(source)[0]?.bucket).toBe("Claude");
    expect(read({ ...source, error: "Unavailable" })).toEqual([]);
  });
  it("never claims stale, reset, future-dated or disconnected reports are current", () => {
    const [r] = readOne("codex", [windowOf("primary", 88)]);
    expect(availableAt(r!, now + 31 * 60_000)).toBe(null);
    expect(availableAt(r!, now - 3 * 60_000)).toBe(null);
    expect(availableAt({ ...r!, window: { ...r!.window, resetsAt: stamp } }, now)).toBe(null);
    expect(availableAt({ ...r!, checkedAt: "bad date" }, now)).toBe(null);
    expect(availableAt({ ...r!, window: { ...r!.window, usedPercent: 101 } }, now)).toBe(null);
    expect(allowanceSummary([], now).map((s) => s.minimum)).toEqual([null, null, null]);
  });
  it("distinguishes completely spent, nearly spent and missing readings", () => {
    expect([null, 0, 0.15, 1.99, 10.9, 100].map(formatRemaining)).toEqual([
      "–",
      "0%",
      "<1%",
      "1%",
      "10%",
      "100%",
    ]);
  });
});
