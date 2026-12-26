import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import type {
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshot,
} from "@t3tools/contracts/providerUsageLimits";
import { describe, expect, it } from "vite-plus/test";
import {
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
    expect(summary.map((s) => s.bucket)).toEqual(["Claude", "Astra", "Antigravity"]);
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
      window: { ...r.window, usedPercent: 16 },
    }));
    const expected = allowanceSummary(active, now)[1];
    expect(expected?.minimum).toBe(15);
    expect(allowanceSummary([...backup, ...active], now)[1]).toEqual(expected);
    expect(allowanceSummary([...active, ...backup], now)[1]).toEqual(expected);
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
    expect(cursor.map((s) => s.bucket)).toEqual(["Claude", "Astra", "Grok", "Other"]);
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
  it("only displays the Antigravity family that sets the lowest limit, preferring Gemini on ties", () => {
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
    expect(run(0).rows.map((r) => r.window.id)).toEqual(["gemini-5h", "gemini-weekly"]);
    expect(run(95).rows.map((r) => r.window.id)).toEqual(["3p-5h", "3p-weekly"]);
    expect(run(95).minimum).toBe(5);
  });
  it("shows a single weekly Astra window when that is all T3 reports", () => {
    const [astra] = readOne("codex", [{ ...windowOf("primary", 82), kind: "weekly" }]);
    const summary = allowanceSummary([astra!], now)[1]!;
    expect(summary.minimum).toBe(18);
    expect(summary.rows.map((r) => r.window.kind)).toEqual(["weekly"]);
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
