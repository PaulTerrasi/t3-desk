import "~/index.css";
import { EnvironmentId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { appendTerminalOutput, EMPTY_TERMINAL_OUTPUT } from "@t3tools/shared/terminalOutput";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { expect, it, onTestFinished, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import { CommandOutputPanel } from "./CommandOutputPanel";

function panel(text: string, width: number, id = "first") {
  const output = appendTerminalOutput(EMPTY_TERMINAL_OUTPUT, text);
  const source = Atom.make(AsyncResult.success({ output, running: true }));
  return (
    <div style={{ width, whiteSpace: "pre-wrap", lineHeight: "20px" }}>
      <CommandOutputPanel
        environmentId={EnvironmentId.make("local")}
        threadId={ThreadId.make("one")}
        itemId={TurnItemId.make(id)}
        source={() => source}
      />
    </div>
  );
}

function scrollElement(container: HTMLElement) {
  const viewport = container.querySelector<HTMLDivElement>(".overflow-auto");
  if (!viewport) throw new Error("The command viewport did not open");
  return viewport;
}

it.each([320, 1120])("preserves a selection during a streamed append at %i px", async (width) => {
  const first = "reading a result\n".repeat(300);
  await using screen = await render(panel(first, width));
  const element = scrollElement(screen.container);
  const selection = window.getSelection()!;
  onTestFinished(() => selection.removeAllRanges());
  const text = element.firstChild!;
  selection.setBaseAndExtent(text, 5, text, 30);
  const selected = selection.toString();
  expect(selected).not.toBe("");
  await screen.rerender(panel(first + "appended", width));
  expect(selection.toString()).toBe(selected);
  await act(async () => {
    selection.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
  });
  await vi.waitFor(() => expect(element.textContent).toContain("appended"));
});

it.each([320, 1120])(
  "retains a scrolled-back tail and catches up at the end at %i px",
  async (width) => {
    const first = Array.from(
      { length: 3900 },
      (_, i) => "line " + String(i).padStart(5, "0") + " continuing\n",
    ).join("");
    await using screen = await render(panel(first, width));
    const viewport = scrollElement(screen.container);
    expect(viewport.scrollTop).toBeGreaterThan(500);
    await act(async () => {
      viewport.scrollTop = 350;
      viewport.dispatchEvent(new Event("scroll"));
    });
    const before = viewport.textContent;
    const appended =
      first +
      "\u001b[34madded line with a long wrapped result\u001b[0m\n".repeat(50) +
      "latest value";
    await screen.rerender(panel(appended, width));
    expect(viewport.scrollTop).toBe(350);
    expect(viewport.textContent?.slice(0, 140)).toBe(before?.slice(0, 140));
    const catchUp = screen.getByRole("button", { name: "Show latest output" });
    await act(async () => {
      if (width === 320) (catchUp.element() as HTMLButtonElement).click();
      else {
        viewport.scrollTop = viewport.scrollHeight;
        viewport.dispatchEvent(new Event("scroll"));
      }
    });
    await vi.waitFor(() => expect(viewport.textContent).toContain("latest value"));
    expect(screen.container.textContent).not.toContain("Show latest output");
    expect(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop).toBeLessThanOrEqual(
      1,
    );
  },
);
