import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { useCommandPaletteMount, useCommandPaletteStore } from "../commandPaletteStore";
import { useThemeEditorStore } from "../components/settings/themeEditorStore";
import { installCommandPaletteCommands } from "./commandPaletteCommands";

const keybindings = compileResolvedKeybindingsConfig([
  { key: "mod+k", command: "commandPalette.toggle" },
  { key: "mod+alt+shift+t", command: "themeEditor.toggle" },
  { key: "mod+u", command: "usage.open" },
]);

function MountedPalette() {
  useCommandPaletteMount();
  return null;
}

function setup() {
  useCommandPaletteStore.setState(useCommandPaletteStore.getInitialState(), true);
  useThemeEditorStore.setState(useThemeEditorStore.getInitialState(), true);
}

describe("command palette shortcuts", () => {
  it("opens the tracker route with Command-U on a Mac", async () => {
    setup();
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    await using screen = await render(<MountedPalette />, { router: "/" });
    using commands = new DisposableStack();
    const bindings = compileResolvedKeybindingsConfig([
      { key: "mod+u", command: "usage.open", when: "!terminalFocus" },
    ]);
    commands.defer(installCommandPaletteCommands(screen.router!, { keybindings: () => bindings }));
    const navigate = vi.spyOn(screen.router!, "navigate");
    const sendKey = (extra: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "u",
        code: "KeyU",
        metaKey: true,
        ...extra,
      });
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(sendKey({ isComposing: true })).toBe(false);
    expect(sendKey({ repeat: true })).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(sendKey()).toBe(true);
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ to: "/usage" });
    await vi.waitFor(() => expect(screen.router!.state.location.pathname).toBe("/usage"));
  });

  it("open the palette while it is mounted, keep it open on repeat, and it closes when it unmounts", async () => {
    setup();
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(<MountedPalette />, { router: "/" });
    using commands = new DisposableStack();
    commands.defer(
      installCommandPaletteCommands(screen.router!, { keybindings: () => keybindings }),
    );

    await userEvent.keyboard("{Control>}k{/Control}");
    expect(useCommandPaletteStore.getState().open).toBe(true);

    const repeatEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      repeat: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(repeatEvent);
    expect(repeatEvent.defaultPrevented).toBe(true);
    expect(useCommandPaletteStore.getState().open).toBe(true);

    await screen.rerender(<div />);
    expect(useCommandPaletteStore.getState().open).toBe(false);
  });
});
