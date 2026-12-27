import { showBootError } from "./lib/bootError";
import { chunkLoadState, handleChunkLoadErrors } from "./lib/chunkReloadGuard";

handleChunkLoadErrors();

// Safari has no Symbol.dispose, so a lowered `using` finds no disposer there and throws.
for (const name of ["dispose", "asyncDispose"] as const) {
  if (!(name in Symbol)) {
    Object.defineProperty(Symbol, name, { value: Symbol.for(`Symbol.${name}`) });
  }
}

// Shared dev chunks need the React refresh preamble first. Catch failures before React mounts.
async function start() {
  const bridge = window.desktopBridge;
  // HTTP previews have no desktop. A packaged desktop must positively match before React mounts.
  if (bridge || window.location.protocol.startsWith("t3code")) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const state = await Promise.race([
        bridge?.getUpdateState(),
        new Promise<undefined>((resolve) => {
          timeout = setTimeout(() => resolve(undefined), 5000);
        }),
      ]);
      if (
        !state?.currentVersion ||
        state.currentVersion !== import.meta.env.APP_VERSION ||
        state.channel !== "nightly"
      ) {
        throw new Error("Desk requires the exact matching Nightly.");
      }
    } catch {
      document.body.textContent =
        "Desk could not confirm this Nightly. Use View → Restore Bundled Frontend if T3 does not reopen.";
      await bridge?.restoreBundledFrontend?.().catch(() => undefined);
      return;
    } finally {
      clearTimeout(timeout);
    }
  }
  return (await import("./main")).startup;
}

export const boot = start().catch((error: unknown) => {
  if (!chunkLoadState.reloadScheduled) showBootError(error);
});
