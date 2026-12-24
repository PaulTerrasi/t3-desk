import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import "~/components/ChatView";
import { type FakeDriver } from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

import { installFakeEnvironment, answerRpc, threadWithHistory } from "../../test/fakeEnvironment";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
function scenario() {
  const group = { id: "atlas", name: "Atlas" };
  const agents = ["Stations", "Routes", "Labels", "Search", "Exports"];
  const messages = [
    "## Swarm\n" + JSON.stringify(agents.slice(0, 4)),
    "## Review\n1. MAP-1 Label each stop? [Stations](t3-thread://v1/Stations)",
    "## Swarm\n" + JSON.stringify(agents),
    "## Dissolve swarm",
  ];
  let step = 0;
  let read = 0;
  let ready = Promise.resolve();
  const fixtures = () =>
    ["Queue", "Lead", ...agents].map((id) => ({
      ...threadWithHistory(id, 1),
      title: id === "Queue" ? "Review · Atlas" : id,
      group,
      latestUserMessageAt: DateTime.makeUnsafe(
        "2026-12-01T10:00:0" + (id === "Queue" ? step : 0) + ".000Z",
      ),
    }));
  const settings = { threadGroupsEnabled: true };
  const env = installFakeEnvironment(fixtures(), { settings, acceptCommands: true });
  const rpc = answerRpc(ORCHESTRATION_V2_WS_METHODS.getThreadProjection, () => {
    read = step;
    const snapshot = messages.slice(0, 2 + step).map((text, i) => ({
      id: "request" + i,
      role: "user",
      createdBy: "agent",
      creationSource: "mcp",
      senderThreadId: "Lead",
      text,
      streaming: false,
    }));
    return Effect.promise(async () => {
      await ready;
      return { messages: snapshot, runs: [] };
    });
  });
  return {
    update() {
      const p = Promise.withResolvers<void>();
      ready = p.promise;
      step++;
      const next = installFakeEnvironment(fixtures(), { settings, acceptCommands: true });
      return {
        pending: () => read === step,
        release: () => p.resolve(),
        [Symbol.dispose]: () => {
          p.resolve();
          next[Symbol.dispose]();
        },
      };
    },
    [Symbol.dispose]() {
      rpc[Symbol.dispose]();
      env[Symbol.dispose]();
    },
  };
}

import { useReviewSession } from "./workstreams/reviewSession";
it("holds the confirmed roster until replacement, then leaves Review on dissolution without losing a draft", async () => {
  const size = [innerWidth, innerHeight] as const;
  await using restore = { [Symbol.asyncDispose]: () => page.viewport(...size) };
  await page.viewport(1360, 900);
  using demo = scenario();
  await using app = await openApp("/environment-render/Lead");
  const workers = (n: number) =>
    expect(
      [...document.querySelectorAll("button")].some((b) => b.textContent === "Workers" + n),
    ).toBe(true);
  const controls = () => document.querySelector('[aria-label="Active review"]');
  await vi.waitFor(() => workers(4), { timeout: 7000 });
  await vi.waitFor(
    () => expect(document.querySelector('[contenteditable="true"][role="textbox"]')).toBeTruthy(),
    { timeout: 7000 },
  );
  const decision = page.getByText("Label each stop?", { exact: true }).first();
  await expect.element(decision).toBeVisible();
  decision.element().closest("button")!.click();
  await vi.waitFor(() => expect(controls()).toBeTruthy(), { timeout: 7000 });
  const route = app.router.state.location.pathname;
  expect(route).toContain("Stations");
  const editor = document.querySelector<HTMLElement>('[contenteditable="true"][role="textbox"]')!;
  editor.focus();
  await userEvent.keyboard("Keep my map draft");
  await vi.waitFor(() => expect(editor.textContent).toContain("Keep my map draft"));
  using replace = demo.update();
  await vi.waitFor(() => expect(replace.pending()).toBe(true));
  workers(4);
  expect(controls()).toBeTruthy();
  replace.release();
  await vi.waitFor(() => workers(5));
  using dissolve = demo.update();
  await vi.waitFor(() => expect(dissolve.pending()).toBe(true));
  workers(5);
  expect(controls()).toBeTruthy();
  dissolve.release();
  await vi.waitFor(() => expect(useReviewSession.getState().session).toBeNull());
  expect(controls()).toBeNull();
  expect(app.router.state.location.pathname).toBe(route);
  expect(
    document
      .querySelector('[data-testid^="sidebar-row-"][aria-current="page"]')
      ?.getAttribute("aria-label"),
  ).toContain("Stations");
  expect(editor.isConnected).toBe(true);
  expect(editor.textContent).toContain("Keep my map draft");
}, 20000);
