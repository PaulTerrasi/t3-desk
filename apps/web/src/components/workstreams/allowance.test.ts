import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { UsageLimitSourceId } from "@t3tools/contracts/usageLimitSourceId";
import type {
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshot,
} from "@t3tools/contracts/providerUsageLimits";
import { describe, expect, it } from "vite-plus/test";
import { allowanceReadings, allowanceSummary, availableAt, formatRemaining } from "./allowance";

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
describe("remaining limits in the desktop sidebar", () => {
  it("takes the lowest window, separates machines and sorts independently of arrival order", () => {
    const one = environment("Studio", "codex", [
      windowOf("secondary", 13),
      windowOf("primary", 20),
    ]);
    const two = environment("Orchard", "codex", [
      windowOf("primary", 88),
      windowOf("secondary", 66),
    ]);
    const read = allowanceReadings(new Map([one, two]));
    const summary = allowanceSummary(read, now);
    expect(summary.map((s) => s.minimum)).toEqual([null, 12, null, null]);
    expect(summary[1]!.rows.map((r) => r.machine)).toEqual([
      "Orchard",
      "Orchard",
      "Studio",
      "Studio",
    ]);
    expect(allowanceSummary(allowanceReadings(new Map([two, one])), now)).toEqual(summary);
    const partial = allowanceSummary(
      allowanceReadings(new Map([one, two]), new Set(["Orchard"])),
      now,
    );
    expect(partial[1]).toMatchObject({ minimum: 80, partial: true });
  });
  it("maps Grok Build, legacy Grok and other providers, separately from Claude and Astra", () => {
    const snapshot = new Map([
      environment("A", "cursor", [windowOf("totalPercentUsed", 78)]),
      environment("B", "grok", [windowOf("weekly", 25)]),
      environment("C", "antigravity", [windowOf("weekly", 50)]),
      environment("D", "claudeAgent", [windowOf("five_hour", 43), windowOf("monthly_spend", 100)]),
      environment("E", "codex", [
        windowOf("primary", 17),
        windowOf("individual", 100),
        windowOf("secondary", 4, ["gpt-6.3-astra"]),
        windowOf("other", 22, ["another"]),
      ]),
    ]);
    const summary = allowanceSummary(allowanceReadings(snapshot), now);
    expect(summary.map((s) => s.minimum)).toEqual([57, 83, 22, 50]);
    expect(summary.map((s) => s.rows.length)).toEqual([1, 2, 2, 2]);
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
      allowanceReadings(
        new Map([[id, { ...entry, serverConfig: { providers: [], usageLimitSources: [s] } }]]),
      );
    expect(read(source)[0]?.bucket).toBe("Claude");
    expect(read({ ...source, error: "Unavailable" })).toEqual([]);
  });
  it("never claims stale, reset, future-dated or disconnected reports are current", () => {
    const [r] = allowanceReadings(
      new Map([environment("Test", "codex", [windowOf("primary", 88)])]),
    );
    expect(availableAt(r!, now + 31 * 60_000)).toBe(null);
    expect(availableAt(r!, now - 3 * 60_000)).toBe(null);
    expect(availableAt({ ...r!, window: { ...r!.window, resetsAt: stamp } }, now)).toBe(null);
    expect(availableAt({ ...r!, connected: false }, now)).toBe(null);
    expect(availableAt({ ...r!, checkedAt: "bad date" }, now)).toBe(null);
    expect(availableAt({ ...r!, window: { ...r!.window, usedPercent: 101 } }, now)).toBe(null);
    expect(allowanceSummary([], now).map((s) => s.minimum)).toEqual([null, null, null, null]);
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
