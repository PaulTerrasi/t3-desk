import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import "~/components/ChatView";
import { installFakeEnvironment, type FakeDriver } from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

it("opens the plan overview with Command-U even when a full tracker is configured", async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await using _restore = {
    [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
  };
  await page.viewport(1360, 900);
  using _environment = installFakeEnvironment([]);
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  const key = "t3code:desk:workstreams:v2";
  const previous = localStorage.getItem(key);
  using cleanup = new DisposableStack();
  const meta = document.createElement("meta");
  meta.name = "desk-home";
  document.head.appendChild(meta);
  cleanup.defer(() => meta.remove());
  cleanup.defer(() => {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  });
  localStorage.setItem(key, JSON.stringify({
    swarms: [], skills: [], home: "", tracker: "http://127.0.0.1:1/usage",
  }));
  await using app = await openApp("/");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  document.body.dispatchEvent(new KeyboardEvent("keydown", {
    bubbles: true, cancelable: true, key: "u", code: "KeyU", metaKey: true,
  }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/usage"));
  await expect.element(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await userEvent.click(page.getByRole("link", { name: "Open tracker in main pane" }));
  await vi.waitFor(() => expect(app.router.state.location.href).toBe("/home?page=tracker"));
  await expect.element(page.getByRole("heading", { name: "Token tracker", exact: true })).toBeVisible();
});
