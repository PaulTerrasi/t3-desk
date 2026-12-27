import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentId, ThreadId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { CircleDotIcon, GitPullRequestIcon, RefreshCwIcon } from "lucide-react";
import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { useEnvironments } from "~/state/environments";
import { buildThreadRouteParams } from "~/threadRoutes";
import type { IssueRowTarget } from "../issue/IssueRow";
import { client as rpc, related } from "./client";
import {
  actionReason,
  executor,
  itemKey,
  itemLabel,
  linkedShells,
  planText,
  projectKey,
  startWork,
  stopWatch,
  watches,
  taskId,
  taskThreads,
  isOpen,
  type Project,
  type Shell,
  type Task,
  type WorkClient,
  type WorkKind,
  type WorkPage,
} from "./workItems";
import { groupWork, address, type Entry } from "./group";

type Props = {
  onTicket: (target: IssueRowTarget) => void;
  onPR: (target: {
    environmentId: EnvironmentId;
    projectId: ProjectId;
    host: string;
    repository: string;
    number: number;
    url: string;
  }) => void;
};
type RowProps = { task: Task; client: WorkClient; shells: readonly Shell[] };
type Feed = { id: string; project: Project; kind: WorkKind };
type Page = WorkPage & { loading?: boolean };
export function WorkBoard(props: Props) {
  const projects = useProjects();
  const { environments } = useEnvironments();
  const shells = useVisibleThreadShells();
  const navigate = useNavigate();
  const client: WorkClient = {
    ...rpc,
    open: (environmentId, threadId) =>
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams({ environmentId, threadId }),
      }),
  };
  const feeds: Feed[] = [];
  for (const project of projects) {
    if (project.archivedAt) continue;
    const caps = environments.find((e) => e.environmentId === project.environmentId)?.serverConfig
      ?.environment.capabilities;
    if (!caps) continue;
    if (caps.issues) feeds.push({ id: projectKey(project) + "issues", project, kind: "issues" });
    if (caps.pullRequests !== false && !project.isScratch)
      feeds.push({ id: projectKey(project) + "prs", project, kind: "prs" });
  }
  const signature = JSON.stringify(feeds.map((f) => f.id));
  const [revision, refresh] = useState(0);
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState<Record<string, Page>>({});
  const [links, setLinks] = useState(new Map<string, readonly string[]>());
  const [partial, setPartial] = useState(false);
  const generation = useRef(0);
  // Keep provider traffic bounded, including the stock host's detail-only relationships.
  const queue = useRef<Array<() => Promise<void>>>([]);
  const busy = useRef(0);
  function enqueue(read: () => Promise<void>) {
    queue.current.push(read);
    function pump() {
      while (busy.current < 3 && queue.current.length) {
        busy.current++;
        void queue.current.shift()!().finally(() => {
          busy.current--;
          pump();
        });
      }
    }
    pump();
  }
  function load({ id, project, kind }: Feed, prior?: Page) {
    const epoch = generation.current;
    setPages((old) => ({ ...old, [id]: { ...(prior ?? { entries: [] }), loading: true } }));
    enqueue(async () => {
      try {
        const page = await (prior?.more?.() ?? client.list(project, kind));
        if (epoch !== generation.current) return;
        setPages((old) => ({
          ...old,
          [id]: { ...page, entries: [...(prior?.entries ?? []), ...page.entries] },
        }));
        if (!feeds.some((f) => f.kind === "prs")) return;
        for (const row of page.entries) {
          if (
            "number" in row ||
            row.projectId !== project.id ||
            !isOpen(row) ||
            row.relatedChanges !== undefined
          )
            continue;
          enqueue(async () => {
            try {
              const urls = await related(project, row);
              if (epoch === generation.current && urls.length)
                setLinks((old) => new Map(old).set(address(project, row), urls));
            } catch {
              if (epoch === generation.current) setPartial(true);
            }
          });
        }
      } catch {
        if (epoch === generation.current)
          setPages((old) => ({
            ...old,
            [id]: {
              ...(prior ?? { entries: [] }),
              loading: false,
              error: "Could not load " + (kind === "prs" ? "pull requests" : "tickets") + ".",
            },
          }));
      }
    });
  }
  useEffect(() => {
    setPages({});
    setLinks(new Map());
    setPartial(false);
    for (const feed of feeds) load(feed);
    return () => {
      generation.current++;
      queue.current = [];
    };
  }, [signature, revision]);
  const groups = groupWork(
    feeds.map((f) => ({ project: f.project, rows: pages[f.id]?.entries ?? [] })),
    links,
  );
  const term = query.trim().toLowerCase();
  const loading = feeds.some((f) => !pages[f.id] || pages[f.id]?.loading);
  function open({ project, row }: Entry) {
    const common = {
      environmentId: project.environmentId,
      projectId: project.id,
      host: row.host,
      url: row.url,
    };
    if ("number" in row) props.onPR({ ...common, repository: row.repository, number: row.number });
    else props.onTicket({ ...common, scope: row.scope, tracker: row.tracker, key: row.key });
  }
  function renderRow(entry: Entry, nested = false) {
    const { project, row } = entry;
    const pr = "number" in row;
    const repository = pr ? row.repository : row.scope;
    const reason = actionReason(row, linkedShells(project, row, shells));
    const Icon = pr ? GitPullRequestIcon : CircleDotIcon;
    return (
      <div key={address(project, row)} className={nested ? "ms-4 border-s ps-4" : ""}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md px-2 py-2 hover:bg-muted/50">
          <button
            className="flex min-w-0 flex-[1_1_13rem] items-start gap-2 text-left"
            onClick={() => open(entry)}
          >
            <Icon
              aria-hidden
              className={
                "mt-0.5 size-4 shrink-0 " + (pr ? "text-primary" : "text-muted-foreground")
              }
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium break-words">{row.title}</span>
              <span className="text-xs text-muted-foreground">
                {pr ? (row.isDraft ? "Draft PR " : "PR ") : "Ticket "}
                {itemLabel(row)} · {repository}
                {nested ? " · " + project.title : ""}
                {reason ? " · " + reason : ""}
              </span>
            </span>
          </button>
          <Actions
            client={client}
            shells={shells}
            task={{ project, repository, row, tickets: [row] }}
          />
        </div>
        {entry.children.map((child) => renderRow(child, true))}
        {entry.external.map((url) => (
          <a
            key={url}
            className="ms-8 block truncate text-xs underline"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Linked PR · {new URL(url).pathname}
          </a>
        ))}
        {entry.also.map((child) => (
          <button
            key={itemKey(child.row)}
            className="ms-8 text-xs underline"
            onClick={() => open(child)}
          >
            Linked PR {itemLabel(child.row)} · {child.project.title}
          </button>
        ))}
      </div>
    );
  }
  let previous = "";
  let planningId: string | undefined;
  const visible = groups.flatMap(([id, g]) => {
    const matched = g.rows.filter((e) =>
      [
        g.project.title,
        g.planningProject?.name,
        g.milestone,
        g.repository,
        ...[e, ...e.children, ...e.also].flatMap((x) => [
          x.row.title,
          itemLabel(x.row),
          x.project.title,
        ]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
    if (!matched.length) return [];
    const heading = previous !== projectKey(g.project);
    previous = projectKey(g.project);
    const showPlanning = heading || planningId !== g.planningProject?.id;
    planningId = g.planningProject?.id;
    const tickets = g.rows.map((e) => e.row).filter((r) => !("number" in r));
    return [
      <section key={id} className="space-y-2">
        {heading && (
          <h2 className="mt-3 text-lg font-semibold tracking-tight">{g.project.title}</h2>
        )}
        {showPlanning && g.planningProject && (
          <h3 className="font-medium">
            {g.planningProject.name}{" "}
            <span className="text-xs text-muted-foreground">{g.planningProject.status}</span>
          </h3>
        )}
        <div className="border-b pb-2 text-xs text-muted-foreground">
          {g.milestone && (
            <strong className="me-2 text-sm font-medium text-foreground">{g.milestone}</strong>
          )}
          {g.repository}
          {g.milestone && tickets[0] && (
            <Planning
              client={client}
              shells={shells}
              partial={feeds.some(
                (f) =>
                  f.project === g.project &&
                  (pages[f.id]?.more || pages[f.id]?.error || pages[f.id]?.loading),
              )}
              task={{ ...g, row: tickets[0], tickets, planning: true }}
            />
          )}
        </div>
        <div className="divide-y divide-border/50">{matched.map((e) => renderRow(e))}</div>
      </section>,
    ];
  });
  return (
    <>
      <div className="flex items-center gap-2">
        <input
          type="search"
          aria-label="Filter active work"
          placeholder="Find a PR, ticket, project or milestone"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
        />
        <button
          aria-label="Refresh active work"
          className="rounded-md border p-2 hover:bg-muted"
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCwIcon className="size-4" />
        </button>
      </div>
      {visible}
      {loading ? (
        <p role="status">Loading active work…</p>
      ) : !visible.length ? (
        <p role="status">{term ? "No matching work" : "No active work"}</p>
      ) : null}
      {partial && (
        <p className="text-xs text-muted-foreground">Some ticket links could not be checked.</p>
      )}
      {feeds.map((f) => {
        const page = pages[f.id];
        return page && !page.loading && (page.error || page.more) ? (
          <div className="text-sm" key={f.id}>
            {f.project.title} · {page.error}{" "}
            <button className="underline" onClick={() => load(f, page.more ? page : undefined)}>
              {page.more ? "Load more" : "Retry"} {f.kind === "prs" ? "PRs" : "tickets"}
            </button>
          </div>
        ) : null;
      })}
    </>
  );
}
function Planning({ task, shells, client, partial }: RowProps & { partial: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>();
  const text = draft ?? planText(task);
  return (
    <div className="pw-plan">
      <button
        className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
        aria-expanded={editing}
        onClick={() => setEditing(!editing)}
      >
        {editing ? "Close" : "Plan milestone"}
      </button>
      {editing && (
        <div className="my-3 space-y-2 text-sm">
          <label>
            Milestone instructions
            <textarea
              className="mt-2 block w-full rounded-md border bg-background p-3"
              autoFocus
              value={text}
              rows={7}
              onChange={(e) => setDraft(e.currentTarget.value)}
            />
          </label>
          {partial && (
            <small>
              Includes loaded tickets only. Load all pages before planning the full milestone.
            </small>
          )}
          <Actions task={task} client={client} shells={shells} draft={text} />
        </div>
      )}
    </div>
  );
}
// A long list should not issue every linked-thread RPC in one frame.
const pendingLookups: Array<() => void> = [];
let runningLookups = 0;
async function lookupLinks(
  client: WorkClient,
  project: Project,
  row: Task["row"],
  mounted: () => boolean,
) {
  if (runningLookups >= 3) await new Promise<void>((resolve) => pendingLookups.push(resolve));
  else runningLookups++;
  try {
    return mounted() ? await client.links(project, row) : [];
  } finally {
    const next = pendingLookups.shift();
    if (next) next();
    else runningLookups--;
  }
}
function Actions({
  task,
  shells,
  client,
  draft = "",
  ready = true,
}: RowProps & { draft?: string; ready?: boolean }) {
  const { project, row, planning } = task;
  const [target, setTarget] = useState<ThreadId>();
  const [lookup, setLookup] = useState<"reading" | "ready" | "failed">("reading");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const local = planning ? [] : linkedShells(project, row, shells);
  const localIds = JSON.stringify(local.map((s) => s.id));
  const key = planning
    ? JSON.stringify([
        projectKey(project),
        row.host,
        task.repository,
        task.planningProject?.id,
        task.milestoneId ?? task.milestone,
      ])
    : itemKey(row);
  const [started, setStarted] = useState<ThreadId>();
  useEffect(() => {
    let keep = true;
    async function find() {
      const id = await taskId(task);
      if (!keep) return;
      const links = planning ? [] : await lookupLinks(client, project, row, () => keep);
      if (!keep) return;
      const { active, retired } = taskThreads(project, id, shells, links);
      const linked = executor(project, links, local, row);
      setTarget(linked && !retired.has(linked) ? linked : active);
      setLookup("ready");
    }
    void find().catch(() => {
      if (keep) setLookup("failed");
    });
    return () => {
      keep = false;
    };
  }, [key, localIds, client.links]);
  const existing = started ?? target ?? local[0]?.id;
  const owner = local.find((t) => watches(row, t));
  const [stopped, setStopped] = useState(false);
  async function stop() {
    if (!owner) return;
    setPending(true);
    try {
      await stopWatch(client, row, owner);
      setStopped(true);
      setNotice("Watch stopped.");
    } catch {
      setNotice("Could not stop this watch.");
    } finally {
      setPending(false);
    }
  }
  async function run() {
    setPending(true);
    setNotice("");
    try {
      const result = await startWork(client, task, shells, draft, existing);
      setStarted(result.id);
      setNotice(
        result.warning ??
          (planning ? "Plan requested." : "number" in row ? "Review requested." : "Thread ready."),
      );
    } catch {
      setNotice("Could not confirm this request. Check the thread before retrying.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {existing && (
        <button
          className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
          onClick={() => client.open(project.environmentId, existing)}
        >
          {planning ? "Open plan" : "Open thread"}
        </button>
      )}
      {(!existing || planning || "number" in row) && !started && (
        <button
          className="rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
          disabled={!ready || lookup !== "ready" || pending || (planning && !draft.trim())}
          onClick={() => void run()}
        >
          {pending
            ? "Sending…"
            : planning
              ? "Send plan"
              : "number" in row
                ? "Start review"
                : "Start ticket"}
        </button>
      )}
      {owner && !stopped && (
        <button
          className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
          disabled={pending}
          onClick={() => void stop()}
        >
          Stop watching
        </button>
      )}
      {lookup === "failed" && <small>Could not check linked threads. Reopen to retry.</small>}
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}
