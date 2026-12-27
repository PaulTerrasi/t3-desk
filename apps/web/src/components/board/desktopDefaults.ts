import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerSettings } from "@t3tools/contracts/settings";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { T3ProjectFile } from "@t3tools/contracts/t3ProjectFile";
import { resolveNewThreadEnvMode, resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import { resolveCompatibleRuntimeMode } from "../chat/runtimeModeConfig";
import { resolveNewDraftStartFromOrigin } from "~/lib/chatThreadActions";

// Matches the desktop new-thread flow without opening or overwriting a composer draft.
// Existing threads use message.dispatch and never pass through this resolver.
export function desktopDefaults({
  source,
  settings,
  providers,
  file,
  projectHasThreads,
  newProjectsRoot,
  fallback,
}: {
  source: EnvironmentProject;
  settings: ServerSettings;
  providers: readonly ServerProvider[];
  file: T3ProjectFile | null;
  projectHasThreads: boolean;
  newProjectsRoot: string | null | undefined;
  fallback: ModelSelection | null;
}) {
  const projectSettings = resolveProjectSettings(settings, source.id, source, file);
  const { defaultModelSelection, defaultRuntimeMode, newWorktreesStartFromOrigin } =
    projectSettings.settings;
  const { selection } = resolveNewThreadModelSelection({
    defaultSelection: defaultModelSelection ?? fallback,
    fallbackSelection: settings.fallbackModelSelection ?? null,
    providers,
    settings,
    projectId: source.id,
    now: Date.now(),
  });
  if (!selection) throw Error("No project provider available.");
  const provider = providers.find((p) => p.instanceId === selection.instanceId);
  const { mode } = resolveCompatibleRuntimeMode(
    defaultRuntimeMode,
    provider?.supportedRuntimeModes,
  );
  const envMode = resolveNewThreadEnvMode({
    projectSettings,
    workspaceRoot: source.workspaceRoot,
    newProjectsRoot,
    projectHasThreads,
  });
  // Leave branch resolution and all provider and managed-policy checks to the host.
  const workspaceStrategy =
    envMode === "worktree" && !source.isScratch
      ? {
          type: "worktree" as const,
          startFromOrigin: resolveNewDraftStartFromOrigin({ envMode, newWorktreesStartFromOrigin }),
        }
      : { type: "root" as const };
  return { modelSelection: selection, runtimeMode: mode, workspaceStrategy };
}
