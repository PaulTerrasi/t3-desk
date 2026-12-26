import { Link } from "@tanstack/react-router";
import { createListedThreadGroupsCache } from "@t3tools/client-runtime/state/thread-groups";
import { T, useGT } from "gt-react";
import { ChartNoAxesColumnIcon, HouseIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { randomUUID } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogPanel,
  DialogFooter,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { type Swarm, useWorkstreams } from "./preferences";
import { shellKey } from "./review";

const navItem =
  "flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-secondary-label hover:bg-sidebar-row-hover hover:text-foreground [&.active]:bg-sidebar-row-hover [&.active]:text-foreground";
const selectBox =
  "block w-full truncate rounded-md border bg-background px-2 py-2 text-sm text-foreground";

export function WorkstreamNav({ quick }: { quick: ReactNode }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <nav
      className="mx-1 mb-1 any-pointer-coarse:mt-5 flex items-center gap-0.5 border-b border-sidebar-border/70 pb-1.5 [-webkit-app-region:no-drag]"
      aria-label={gt`Workspace`}
    >
      <Link to="/home" className={navItem}>
        <HouseIcon className="size-3.5 shrink-0" />
        <span className="truncate">
          <T>Home</T>
        </span>
      </Link>
      <Link to="/usage" className={navItem}>
        <ChartNoAxesColumnIcon className="size-3.5 shrink-0" />
        <span className="truncate">
          <T>Token tracker</T>
        </span>
      </Link>
      <span className="ms-auto" />
      {quick}
      <Button
        type="button"
        className="shrink-0"
        size="icon-xs"
        variant="ghost-muted"
        aria-label={gt`Manage workstreams`}

        onClick={() => setOpen(true)}
      >
        <Settings2Icon />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? <WorkstreamSettings close={() => setOpen(false)} /> : null}
      </Dialog>
    </nav>
  );
}

function WorkstreamSettings({ close }: { close: () => void }) {
  const gt = useGT();
  const threads = useQuietThreadShells();
  const [readGroups] = useState(createListedThreadGroupsCache);
  const groups = readGroups(threads);
  const [saved, save] = useWorkstreams();
  const [groupId, setGroup] = useState(groups[0]?.id ?? saved.swarms[0]?.groupId ?? "");
  const [draft, setDraft] = useState(() => ({
    ...saved,
    swarms: saved.swarms.map((s) => ({ ...s, editId: s.review })),
  }));
  const absent = [...new Set(draft.swarms.map((s) => s.groupId))].filter(
    (id) => !groups.some((g) => g.id === id),
  );
  const members = threads.filter((t) => t.archivedAt === null && t.group?.id === groupId);
  const skill = draft.skills.find((s) => s.groupId === groupId)?.name ?? "";
  const allRoles = (s: Swarm) => [s.review, s.lead, ...s.agents].filter(Boolean);
  const occupied = draft.swarms.flatMap(allRoles);
  const valid =
    draft.swarms.every((s) => s.name.trim() && s.review && s.lead) &&
    new Set(occupied).size === occupied.length &&
    draft.skills.every((s) => /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(s.name));
  const replace = (index: number, value: Swarm | null) =>
    setDraft({
      ...draft,
      swarms: draft.swarms.flatMap((s, i) =>
        index !== i ? [s] : value ? [{ ...value, editId: s.editId }] : [],
      ),
    });
  return (
    <DialogPopup className="sm:w-[32rem]">
      <DialogHeader>
        <DialogTitle>
          <T>Workstreams</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            Each workstream is a T3 group. Skills and swarm roles are saved on this Mac. Your
            threads and pins stay as they are.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-4 text-sm">
          {groups.length === 0 && absent.length === 0 ? (
            <p>
              <T>
                Choose a workstream when you start a thread. Enable thread groups in Labs first.
              </T>
            </p>
          ) : (
            <>
              <label className="grid gap-1.5">
                <T>Workstream</T>
                <select
                  className={selectBox}
                  value={groupId}
                  onChange={(e) => setGroup(e.currentTarget.value)}
                >
                  {absent.map((id) => (
                    <option key={id} value={id}>
                      {gt`Unavailable workstream`} ·{" "}
                      {draft.swarms.find((s) => s.groupId === id)?.name}
                    </option>
                  ))}
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5">
                <T>Optional skill</T>
                <Input
                  value={skill}
                  placeholder={gt`Local skill name`}
                  onChange={(e) => {
                    const name = e.target.value.trim().replace(/^\$/, "");
                    setDraft({
                      ...draft,
                      skills: [
                        ...draft.skills.filter((s) => s.groupId !== groupId),
                        ...(name ? [{ groupId, name }] : []),
                      ],
                    });
                  }}
                />
                <span className="text-xs text-muted-foreground">
                  <T>
                    Adds a shortcut to insert the skill into a new draft. Use an installed skill.
                  </T>
                </span>
              </label>
              <div className="border-t pt-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium">
                    <T>Swarms</T>
                  </h3>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={members.length < 2}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        swarms: [
                          ...draft.swarms,
                          {
                            groupId,
                            name: "",
                            lead: "",
                            review: "",
                            agents: [],
                            editId: randomUUID(),
                          },
                        ],
                      })
                    }
                  >
                    <PlusIcon />
                    <T>Add swarm</T>
                  </Button>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  <T>
                    Pair a lead with a separate review thread. Pin the review thread for quick
                    access on your phone. Other threads stay independent.
                  </T>
                </p>
              </div>
              {saved.swarms.some(
                (prev) =>
                  prev.groupId === groupId && !draft.swarms.some((s) => s.editId === prev.review),
              ) ? (
                <p role="status" className="text-xs text-secondary-label">
                  <T>
                    Saving removes this swarm from the sidebar. Its conversations, pins and review
                    list will stay in the workstream.
                  </T>
                </p>
              ) : null}
              {draft.swarms.map((s, i) => {
                if (s.groupId !== groupId) return null;
                const available = (key: string) => !occupied.includes(key);
                return (
                  <div className="space-y-3 rounded-lg border p-3" key={s.editId}>
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={gt`Swarm name`}
                        maxLength={60}
                        placeholder={gt`Swarm name`}
                        value={s.name}
                        onChange={(e) => replace(i, { ...s, name: e.target.value })}
                      />
                      <Button
                        size="xs"
                        variant="ghost-muted"
                        aria-label={gt`Dissolve swarm`}
                        onClick={() => replace(i, null)}
                      >
                        <T>Dissolve</T>
                      </Button>
                    </div>
                    {(["review", "lead"] as const).map((role) => (
                      <label key={role} className="grid gap-1.5 text-xs text-muted-foreground">
                        {role === "review" ? gt`Review thread` : gt`Lead`}
                        <select
                          className={selectBox}
                          value={s[role]}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (role === "lead")
                              replace(i, {
                                ...s,
                                lead: next,
                                agents: [
                                  ...s.agents.filter((k) => k !== next),
                                  ...(s.lead && members.some((t) => shellKey(t) === s.lead)
                                    ? [s.lead]
                                    : []),
                                ],
                              });
                            else replace(i, { ...s, review: next });
                          }}
                        >
                          <option value="">{gt`Choose a thread`}</option>
                          {s[role] && !members.some((t) => shellKey(t) === s[role]) && (
                            <option value={s[role]}>{gt`Unavailable thread`}</option>
                          )}
                          {members
                            .filter(
                              (t) =>
                                s[role] === shellKey(t) ||
                                (role === "lead" && s.agents.includes(shellKey(t))) ||
                                available(shellKey(t)),
                            )
                            .map((t) => (
                              <option value={shellKey(t)} key={shellKey(t)}>
                                {t.title}
                                {t.pinnedAt ? gt` (pinned)` : ""}
                              </option>
                            ))}
                        </select>
                      </label>
                    ))}
                    <fieldset className="grid gap-1.5">
                      <legend className="mb-1 text-xs text-muted-foreground">
                        <T>Other agents</T>
                      </legend>
                      {s.agents
                        .filter((key) => !members.some((t) => shellKey(t) === key))
                        .map((key) => (
                          <label className="flex items-center gap-2 text-sm" key={key}>
                            <input
                              type="checkbox"
                              checked
                              onChange={() =>
                                replace(i, { ...s, agents: s.agents.filter((k) => k !== key) })
                              }
                            />
                            <T>Unavailable agent</T> · <T>Uncheck to remove</T>
                          </label>
                        ))}
                      {members
                        .filter((t) => s.agents.includes(shellKey(t)) || available(shellKey(t)))
                        .map((t) => {
                          const key = shellKey(t);
                          return (
                            <label key={key} className="flex min-w-0 items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={s.agents.includes(key)}
                                onChange={(e) =>
                                  replace(i, {
                                    ...s,
                                    agents: e.target.checked
                                      ? [...s.agents, key]
                                      : s.agents.filter((k) => k !== key),
                                  })
                                }
                              />
                              <span className="truncate">{t.title}</span>
                            </label>
                          );
                        })}
                    </fieldset>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost-muted" onClick={close}>
          <T>Cancel</T>
        </Button>
        <Button
          disabled={!valid}
          onClick={() => {
            save((prev) => ({
              ...prev,
              skills: draft.skills,
              swarms: draft.swarms.map((s) => ({
                groupId: s.groupId,
                review: s.review,
                lead: s.lead,
                agents: s.agents,
                name: s.name.trim(),
              })),
            }));
            close();
          }}
        >
          <T>Save</T>
        </Button>
      </DialogFooter>
    </DialogPopup>
  );
}
