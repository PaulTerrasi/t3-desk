import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  createListedThreadGroupsCache,
  threadGroupName,
} from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, LayersIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { randomUUID } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useWorkstreams } from "./preferences";

export function WorkstreamPicker({ draftId }: { draftId: DraftId }) {
  const gt = useGT();
  const [prefs] = useWorkstreams();
  const [readGroups] = useState(createListedThreadGroupsCache);
  const groups = readGroups(useQuietThreadShells());
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = useComposerDraftStore((s) => s.getDraftSession(draftId)?.group);
  const name = threadGroupName(query);
  const matches = groups.filter((g) => !name || g.name.toLowerCase().includes(name.toLowerCase()));
  const exact = matches.find((g) => g.name.toLowerCase() === name?.toLowerCase());
  const skill = prefs.skills.find((s) => s.groupId === selected?.id)?.name;
  const hasSkill = useComposerDraftStore((s) =>
    skill ? (s.getComposerDraft(draftId)?.prompt ?? "").split(/\s+/).includes(`$${skill}`) : false,
  );
  const choose = (group: ThreadGroup | null) => {
    const state = useComposerDraftStore.getState();
    const session = state.getDraftSession(draftId);
    if (!session) return;
    state.setLogicalProjectDraftThreadId(
      session.logicalProjectKey,
      scopeProjectRef(session.environmentId, session.projectId),
      draftId,
      { group },
    );
    setOpen(false);
  };
  const row =
    "flex w-full min-w-0 items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent";
  return (
    <div className="pointer-events-auto flex min-w-0 max-w-full flex-wrap items-center justify-center gap-2">
      <Popover
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (value) setQuery("");
        }}
      >
        <PopoverTrigger aria-label={gt`Choose workstream`} className="min-w-0 max-w-full">
          <span className="flex min-w-0 max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-foreground hover:bg-accent">
            <LayersIcon className="size-4 shrink-0 text-secondary-label" />
            <span className="truncate">{selected?.name ?? gt`No workstream`}</span>
            <ChevronDownIcon className="size-4 shrink-0 text-secondary-label" />
          </span>
        </PopoverTrigger>
        <PopoverPopup align="center" className="w-72" initialFocus>
          <Input
            aria-label={gt`Find or create a workstream`}
            placeholder={gt`Find or create a workstream`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && name) {
                e.preventDefault();
                choose(exact ?? (matches.length === 1 ? matches[0]! : { id: randomUUID(), name }));
              }
            }}
          />
          <div className="mt-1 max-h-64 overflow-y-auto">
            {!name && (
              <button type="button" className={row} onClick={() => choose(null)}>
                <T>No workstream</T>
                {!selected && <CheckIcon className="ms-auto size-4" />}
              </button>
            )}
            {matches.map((g) => (
              <button key={g.id} type="button" className={row} onClick={() => choose(g)}>
                <span className="truncate">{g.name}</span>
                {selected?.id === g.id && <CheckIcon className="ms-auto size-4 shrink-0" />}
              </button>
            ))}
            {name && !exact && (
              <button
                type="button"
                className={row}
                onClick={() => choose({ id: randomUUID(), name })}
              >
                <PlusIcon className="size-4 shrink-0" />
                <span className="truncate">{gt`Create “${{ name }}”`}</span>
              </button>
            )}
          </div>
        </PopoverPopup>
      </Popover>
      {skill && (
        <button
          type="button"
          className="rounded-md border px-2 py-1 text-muted-foreground text-xs enabled:hover:bg-accent disabled:opacity-60"
          disabled={hasSkill}
          onClick={() => {
            const state = useComposerDraftStore.getState();
            state.setPrompt(draftId, `$${skill} ${state.getComposerDraft(draftId)?.prompt ?? ""}`);
          }}
        >
          {hasSkill ? gt`Added $${{ skill }}` : gt`Use $${{ skill }}`}
        </button>
      )}
    </div>
  );
}
