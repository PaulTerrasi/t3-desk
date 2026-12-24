import { useNavigate } from "@tanstack/react-router";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import type { IssuesSearch } from "../issue/IssuesPage";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import type { PullRequestsSearch } from "../pullRequest/usePullRequestListView";
import { useEnvironments } from "~/state/environments";

type Kind = "all" | "prs" | "tickets";
export type BoardSearch = PullRequestsSearch & Partial<IssuesSearch> & { board?: Kind };
export const boardSearch = { board: "all", state: "open", involvement: "all" } as const;
export const ticketSearch = (search: IssuesSearch) => ({
  ...boardSearch,
  ...search,
  board: "tickets" as const,
});

export function boardKind(raw: object): Kind {
  const q = raw as Record<string, unknown>;
  if (q.board === "tickets" || q.board === "prs" || q.board === "all") return q.board;
  // Existing PR links may not carry a type.
  return [
    "state",
    "involvement",
    "repository",
    "number",
    "q",
    "projectId",
    "sort",
    "host",
    "review",
    "draft",
    "checks",
    "author",
    "labels",
    "selectedUrl",
    "environmentId",
  ].some((k) => q[k] !== undefined)
    ? "prs"
    : "all";
}
export function isBoard(path: string, search: object) {
  return path === "/pull-requests" && boardKind(search) !== "prs";
}
export function BoardFilter({ value }: { value: Kind }) {
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const caps = environments.flatMap((e) =>
    e.serverConfig ? [e.serverConfig.environment.capabilities] : [],
  );
  return (
    <div className="flex items-center gap-2 text-sm">
      <label className="text-muted-foreground" htmlFor="desk-work-kind">
        Show
      </label>
      <select
        id="desk-work-kind"
        className="rounded-md border bg-background px-2 py-1.5 font-medium"
        value={value}
        onChange={(e) =>
          void navigate({
            to: "/pull-requests",
            search:
              e.target.value === "tickets"
                ? ticketSearch(readIssueListPreferences())
                : e.target.value === "prs"
                  ? { ...readPullRequestListPreferences(), board: "prs" }
                  : boardSearch,
          })
        }
      >
        <option value="all">All active work</option>
        {(value === "prs" || caps.some((c) => c.pullRequests !== false)) && (
          <option value="prs">Pull requests</option>
        )}
        {(value === "tickets" || caps.some((c) => c.issues)) && (
          <option value="tickets">Tickets</option>
        )}
      </select>
    </div>
  );
}
