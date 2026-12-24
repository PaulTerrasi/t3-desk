import { activeRows, itemKey, projectKey, type Project, type Item, type Scope } from "./workItems";
export type Entry = {
  project: Project;
  row: Item;
  children: Entry[];
  also: Entry[];
  external: string[];
};
type Group = Scope & { rows: Entry[] };
export const address = (p: Project, r: Item) => JSON.stringify([projectKey(p), itemKey(r)]);
function urlKey(url: string) {
  try {
    const u = new URL(url);
    return u.host.toLowerCase() + u.pathname.replace(/\/$/, "").toLowerCase();
  } catch {
    return null;
  }
}
export function groupWork(
  sources: readonly { project: Project; rows: readonly Item[] }[],
  links: ReadonlyMap<string, readonly string[]>,
) {
  const rows = new Map<string, Entry>();
  for (const { project, rows: items } of sources) {
    for (const row of activeRows(project, items)) {
      const key = itemKey(row);
      if (!rows.has(key)) rows.set(key, { project, row, children: [], also: [], external: [] });
    }
  }
  const parents = new Map<Entry, Entry[]>();
  const byURL = new Map<string, Entry>();
  const tickets = new Map<string, Entry>();
  for (const entry of rows.values()) {
    const r = entry.row;
    if ("number" in r) {
      const key = urlKey(r.url);
      if (key) byURL.set(key, entry);
    } else if (r.tracker === "github")
      tickets.set(JSON.stringify([r.host, r.scope, r.key].map((s) => s.toLowerCase())), entry);
  }
  function attach(pr: Entry | undefined, ticket: Entry | undefined) {
    if (!pr || !ticket) return;
    const list = parents.get(pr) ?? [];
    if (!list.includes(ticket)) list.push(ticket);
    parents.set(pr, list);
  }
  for (const entry of rows.values()) {
    const { project, row } = entry;
    if ("number" in row) {
      for (const t of row.tickets ?? [])
        attach(
          entry,
          tickets.get(
            JSON.stringify([row.host.toLowerCase(), t.repository.toLowerCase(), String(t.number)]),
          ),
        );
    } else {
      const urls =
        row.relatedChanges?.filter((pr) => pr.state === "open").map((pr) => pr.url) ??
        links.get(address(project, row)) ??
        [];
      for (const url of new Set(urls)) {
        const key = urlKey(url);
        if (!key) continue;
        const pr = byURL.get(key);
        if (pr) attach(pr, entry);
        else if (new URL(url).protocol === "https:") entry.external.push(url);
      }
    }
  }
  for (const [pr, owners] of parents) {
    owners.sort((a, b) => Number(a.project !== pr.project) - Number(b.project !== pr.project));
    owners[0]!.children.push(pr);
    for (const owner of owners.slice(1)) owner.also.push(pr);
  }
  const groups = new Map<string, Group>();
  for (const entry of rows.values()) {
    if (parents.has(entry)) continue;
    const { project, row } = entry;
    const repository = "number" in row ? row.repository : row.scope;
    const milestone = row.milestone;
    const tracker = "number" in row ? row.provider : row.tracker;
    const planningProject = "number" in row ? undefined : row.planningProject;
    const milestoneId = "number" in row ? undefined : row.milestoneId;
    const key = JSON.stringify([
      projectKey(project),
      row.host,
      tracker,
      repository,
      planningProject?.id,
      milestoneId ?? milestone,
    ]);
    const group = groups.get(key) ?? {
      project,
      repository,
      ...(planningProject ? { planningProject } : {}),
      ...(milestoneId ? { milestoneId } : {}),
      ...(milestone ? { milestone } : {}),
      rows: [] as Entry[],
    };
    group.rows.push(entry);
    groups.set(key, group);
  }
  return [...groups].sort(
    ([, a], [, b]) =>
      a.project.title.localeCompare(b.project.title) ||
      projectKey(a.project).localeCompare(projectKey(b.project)) ||
      Number(!a.planningProject) - Number(!b.planningProject) ||
      (a.planningProject?.name ?? "").localeCompare(b.planningProject?.name ?? "") ||
      (a.planningProject?.id ?? "").localeCompare(b.planningProject?.id ?? "") ||
      Number(!a.milestone) - Number(!b.milestone) ||
      (a.milestone ?? "").localeCompare(b.milestone ?? ""),
  );
}
