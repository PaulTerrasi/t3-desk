import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import {
  deriveProviderInstanceEntries,
  resolveProviderInstanceInitials,
} from "~/providerInstances";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

const now = Date.parse("2026-01-01T00:00:00.000Z");

function claude(instanceId: string, usedPercent: number, resetsAt: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName: "Claude",
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", email: `${instanceId}@example.com` },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt: "2026-01-01T00:00:00.000Z",
      windows: [
        {
          id: "seven_day",
          kind: "weekly",
          label: "Weekly",
          usedPercent,
          resetsAt,
          windowDurationMins: 7 * 24 * 60,
        },
      ],
    },
  };
}

it.each([
  ["default account resets first", "2026-01-03T00:00:00.000Z", "2026-01-07T00:00:00.000Z"],
  ["second account resets first", "2026-01-07T00:00:00.000Z", "2026-01-03T00:00:00.000Z"],
])("popover badges match the model picker when the %s", async (_, defaultReset, secondReset) => {
  const providers = [
    claude("claudeAgent", 88, defaultReset),
    claude("claudeAgent_2", 0, secondReset),
  ];
  const entries = deriveProviderInstanceEntries(providers);
  const [defaultBadge, secondBadge] = entries.map((entry) =>
    resolveProviderInstanceInitials(entry, entries),
  );
  expect(defaultBadge).not.toBe(secondBadge);

  await using screen = await render(
    <RegistryContext.Provider value={appAtomRegistry}>
      <UsageLimitsPooled
        now={now}
        presentations={
          new Map([
            [
              EnvironmentId.make("primary"),
              { entry: { target: { label: "Local" } }, serverConfig: { providers } },
            ],
          ])
        }
      />
    </RegistryContext.Provider>,
  );

  const popoverBadge = async (segment: RegExp, left: string) => {
    await screen.getByRole("button", { name: segment }).first().hover();
    // The outgoing segment's panel stays mounted while the shared popover moves.
    const panel = () => page.getByRole("dialog").query()?.querySelector("[data-current]");
    await expect.poll(() => panel()?.textContent).toContain(left);
    return panel()?.querySelector("[aria-hidden]:not(svg)")?.textContent;
  };
  expect({
    default: await popoverBadge(/12% left/, "12%"),
    second: await popoverBadge(/100% left/, "100%"),
  }).toEqual({ default: defaultBadge, second: secondBadge });
});

it.each([true, false])(
  "separates repeated accounts by machine, without reordering at reset (early first %s)",
  async (first) => {
    const early = "2026-01-03T00:00:00.000Z";
    const late = "2026-01-07T00:00:00.000Z";
    const primary = { ...claude("claudeAgent", 88, first ? early : late), displayName: "Everyday" };
    const second = { ...claude("claudeAgent_2", 0, first ? late : early), displayName: "Research" };
    const remote = { ...claude("claudeAgent", 46, late), displayName: "Everyday" };
    type Report = readonly [
      EnvironmentId,
      { entry: { target: { label: string } }; serverConfig: { providers: ServerProvider[] } },
    ];
    const local: Report = [
      EnvironmentId.make("a"),
      {
        entry: { target: { label: "Laptop" } },
        serverConfig: { providers: first ? [second, primary] : [primary, second] },
      },
    ] as const;
    const other: Report = [
      EnvironmentId.make("b"),
      { entry: { target: { label: "Desktop" } }, serverConfig: { providers: [remote] } },
    ] as const;
    await using screen = await render(
      <RegistryContext.Provider value={appAtomRegistry}>
        <UsageLimitsPooled
          now={now}
          presentations={new Map(first ? [local, other] : [other, local])}
        />
      </RegistryContext.Provider>,
    );
    const headings = Array.from(
      screen.container.querySelectorAll("h2,h3"),
      (node) => node.textContent,
    );
    expect(headings).toEqual([
      "Desktop",
      expect.stringContaining("Everyday"),
      "Laptop",
      expect.stringContaining("Everyday"),
      expect.stringContaining("Research"),
    ]);
    const buttons = Array.from(screen.container.querySelectorAll("button[aria-label]"), (node) =>
      node.getAttribute("aria-label"),
    ).filter((name) => name?.includes("% left"));
    expect(buttons).toEqual([
      expect.stringContaining("54% left"),
      expect.stringContaining("12% left"),
      expect.stringContaining("100% left"),
    ]);
    expect(screen.container.textContent).not.toContain("@example.com");
  },
);
