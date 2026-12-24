import { wasLaunchThreadIdTaken } from "@t3tools/client-runtime/errors";
import { readUnloadedThreadCount } from "~/state/olderSettledShelf";
import { useComposerDraftStore } from "~/composerDraftStore";
import { readT3ProjectFile } from "~/lib/t3ProjectFileDefaults";
import { desktopDefaults } from "./desktopDefaults";
import type { Project } from "./workItems";
import type { IssueListEntry } from "@t3tools/contracts/issue";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
  runAtomCommand,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import type { PullRequestListCursors } from "@t3tools/contracts/pullRequest";
import type { IssueListCursors } from "@t3tools/contracts/issue";
import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { readProject, readThreadShells } from "../../state/entities";
import { readEnvironment, readEnvironmentProviders } from "../../state/environments";
import { orchestrationEnvironment } from "../../state/orchestration";
import { resolveProjectDefaultProviderModelSelection } from "../../providerInstances";

import type { WorkClient, WorkPage } from "./workItems";

const methods = [
  WS_METHODS.pullRequestsList,
  WS_METHODS.issuesList,
  WS_METHODS.issuesDetail,
  WS_METHODS.pullRequestsLinkedThreads,
  WS_METHODS.issuesLinkedThreads,
  ORCHESTRATION_V2_WS_METHODS.launchThread,
  ORCHESTRATION_V2_WS_METHODS.getThreadTitles,
  ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
] as const;
const command = <Tag extends (typeof methods)[number]>(tag: Tag) =>
  createEnvironmentRpcCommand(connectionAtomRuntime, { tag, label: "desktop-board:" + tag });
const prs = command(WS_METHODS.pullRequestsList),
  issues = command(WS_METHODS.issuesList),
  issueDetail = command(WS_METHODS.issuesDetail),
  prLinks = command(WS_METHODS.pullRequestsLinkedThreads),
  issueLinks = command(WS_METHODS.issuesLinkedThreads),
  titles = command(ORCHESTRATION_V2_WS_METHODS.getThreadTitles),
  projection = command(ORCHESTRATION_V2_WS_METHODS.getThreadProjection),
  launch = command(ORCHESTRATION_V2_WS_METHODS.launchThread);
async function value<A, E>(request: Promise<AtomCommandResult<A, E>>): Promise<A> {
  const result = await request;
  if (result._tag === "Failure") throw Error("The host could not complete this request.");
  return result.value;
}
const options = { reportFailure: false };
export const client: Omit<WorkClient, "open"> = {
  list(project, kind, filters) {
    const environmentId = project.environmentId;
    const read = async (cursors?: PullRequestListCursors | IssueListCursors): Promise<WorkPage> => {
      const input = {
        projectId: project.id,
        state: "open" as const,
        involvement: "all" as const,
        limit: 50,
        ...(cursors ? { cursors } : {}),
      };
      const result =
        kind === "prs"
          ? await value(runAtomCommand(appAtomRegistry, prs, { environmentId, input }, options))
          : await value(
              runAtomCommand(
                appAtomRegistry,
                issues,
                { environmentId, input: { ...input, ...filters } },
                options,
              ),
            );
      return {
        entries: result.entries,
        ...(result.errors.length ? { error: "Some repositories could not be read." } : {}),
        ...(Object.keys(result.nextCursors).length ? { more: () => read(result.nextCursors) } : {}),
      };
    };
    return read();
  },
  async links({ environmentId, id }, row) {
    const result =
      "number" in row
        ? await value(
            runAtomCommand(
              appAtomRegistry,
              prLinks,
              {
                environmentId,
                input: {
                  projectId: id,
                  host: row.host,
                  repository: row.repository,
                  number: row.number,
                },
              },
              options,
            ),
          )
        : await value(
            runAtomCommand(
              appAtomRegistry,
              issueLinks,
              {
                environmentId,
                input: { tracker: row.tracker, host: row.host, scope: row.scope, key: row.key },
              },
              options,
            ),
          );
    return result.threads;
  },
  async defaults(project) {
    const config = readEnvironment(project.environmentId)?.serverConfig;
    const source = readProject({ environmentId: project.environmentId, projectId: project.id });
    if (!config || !source || source.archivedAt) throw Error("Project unavailable.");
    const { settings } = config;
    const providers = readEnvironmentProviders(project.environmentId) ?? [];
    const file =
      resolveProjectSettings(settings, project.id, source).settings.defaultThreadEnvMode === null
        ? await readT3ProjectFile(project.environmentId, source.workspaceRoot)
        : null;
    const { stickyActiveProvider, stickyModelSelectionByProvider } =
      useComposerDraftStore.getState();
    const sticky = stickyActiveProvider
      ? stickyModelSelectionByProvider[stickyActiveProvider]
      : null;
    const projectHasThreads =
      readThreadShells().some(
        (t) => t.environmentId === project.environmentId && t.projectId === project.id,
      ) || readUnloadedThreadCount([project], []) > 0;
    return desktopDefaults({
      source,
      settings,
      providers,
      file,
      projectHasThreads,
      newProjectsRoot: config.newProjectsRoot,
      fallback:
        (sticky && providers.some((p) => p.instanceId === sticky.instanceId) ? sticky : null) ??
        resolveProjectDefaultProviderModelSelection(providers, settings, project.id),
    });
  },
  async taskState({ environmentId, id }, threadId) {
    // A reload can omit archived and older settled threads. Ask only about the candidate
    // id on an explicit start. An empty record slice never requests conversation history.
    const found = await value(
      runAtomCommand(
        appAtomRegistry,
        titles,
        {
          environmentId,
          input: { threadIds: [threadId] },
        },
        options,
      ),
    );
    if (!Object.hasOwn(found, threadId)) return "missing";
    const { thread } = await value(
      runAtomCommand(
        appAtomRegistry,
        projection,
        {
          environmentId,
          input: { threadId, fields: [] },
        },
        options,
      ),
    );
    if (thread.id !== threadId || thread.projectId !== id) throw Error("Unexpected task thread.");
    return thread.archivedAt || thread.deletedAt ? "retired" : "active";
  },
  async launch(environmentId, input) {
    const result = await runAtomCommand(appAtomRegistry, launch, { environmentId, input }, options);
    if (result._tag === "Success") return result.value.threadId;
    const error = squashAtomCommandFailure(result);
    if (wasLaunchThreadIdTaken(error)) return null;
    throw error;
  },
  async dispatch(environmentId, input) {
    await value(
      runAtomCommand(
        appAtomRegistry,
        orchestrationEnvironment.v2.dispatchCommand,
        { environmentId, input },
        options,
      ),
    );
  },
};

export async function related(project: Project, row: IssueListEntry) {
  const detail = await value(
    runAtomCommand(
      appAtomRegistry,
      issueDetail,
      {
        environmentId: project.environmentId,
        input: {
          projectId: project.id,
          tracker: row.tracker,
          host: row.host,
          scope: row.scope,
          key: row.key,
        },
      },
      options,
    ),
  );
  return detail.linkedPullRequests.filter((pr) => pr.state === "open").map((pr) => pr.url);
}
