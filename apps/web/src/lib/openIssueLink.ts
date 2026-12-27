import { ticketSearch, isBoard, boardKind } from "~/components/board/BoardFilter";
import { issuesSearchFromUrl } from "~/components/issue/issuesSearch.logic";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { IssueTrackerConnectionList } from "@t3tools/contracts/issue";
import { resolveIssueLinkTarget } from "@t3tools/client-runtime/issue-links";
import { useNavigate, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import { readIssueListPreferences } from "../components/issue/issueListPreferences";
import { ISSUES_PANEL_REF, useRightPanelStore } from "../rightPanelStore";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readProjects } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";

/** Recognized ticket links select their detail on the shared board. Modified clicks stay native. */
export function useOpenIssueLink(
  threadRef?: ScopedThreadRef,
  panelRef?: ScopedThreadRef,
): (
  event: Pick<
    MouseEvent<HTMLElement>,
    "preventDefault" | "stopPropagation" | "metaKey" | "ctrlKey"
  > &
    Partial<Pick<MouseEvent<HTMLElement>, "shiftKey" | "altKey">>,
  targetUrl: string,
  targetEnvironmentId?: EnvironmentId,
  trackers?: IssueTrackerConnectionList,
) => boolean {
  const navigate = useNavigate();
  const router = useRouter();
  return (event, targetUrl, targetEnvironmentId, trackers) => {
    // Shift and Alt keep their browser meaning (new window, download), as on commit links.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    const resolvedPanelRef = panelRef ?? threadRef;
    // A list page's panel ref is a placeholder, not an environment; the link names its own.
    const environmentId = threadRef?.environmentId ?? targetEnvironmentId;
    if (resolvedPanelRef === undefined || environmentId === undefined) return false;
    // Read at click time so config/project pushes do not re-render every mounted markdown block.
    const serverConfigs = appAtomRegistry.get(environmentServerConfigsAtom);
    if (serverConfigs.get(environmentId)?.environment.capabilities.issues !== true) return false;
    const target = resolveIssueLinkTarget({
      url: targetUrl,
      projects: readProjects().filter((project) => project.environmentId === environmentId),
      trackers,
    });
    if (target === null) return false;
    event.preventDefault();
    event.stopPropagation();
    const surface = {
      projectId: target.ref.projectId,
      tracker: target.ref.tracker,
      ...(target.ref.host === undefined ? {} : { host: target.ref.host }),
      scope: target.ref.scope,
      key: target.ref.key,
      url: targetUrl,
    };
    const here=router.state.location;
    const current = here.pathname==="/pull-requests" && isBoard(here.pathname,here.search);
    useRightPanelStore.getState().openIssue(ISSUES_PANEL_REF,{...surface,environmentId});
    void navigate({to:"/pull-requests",search:{
      ...ticketSearch(current ? issuesSearchFromUrl(here.search) : readIssueListPreferences()),
      ...(current && boardKind(here.search)==="all" ? {board:"all" as const}:{}),
      selectedEnvironmentId:environmentId,selectedProjectId:target.ref.projectId,
      selectedHost:target.ref.host,tracker:target.ref.tracker,scope:target.ref.scope,key:target.ref.key,
    }});
    return true;
  };
}
