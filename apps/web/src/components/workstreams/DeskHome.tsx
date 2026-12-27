import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  ArrowUpRightIcon,
  BookmarkIcon,
  ChevronsDownIcon,
  DatabaseIcon,
  FileTextIcon,
  LayersIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { DraftId } from "~/composerDraftStore";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn, randomUUID } from "~/lib/utils";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import {
  rankedIdeas,
  refillIdeas,
  useDeskCatalog,
  useIdeaHistory,
  useIdeaSelection,
  type Catalog,
  type Idea,
} from "./deskSuggestions";
import { localPageUrl, useWorkstreams } from "./preferences";

const interactive = "rounded-md hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";
const tint = ["text-info-foreground", "text-warning-foreground", "text-success-foreground"];

export function IdeaContext({ draftId }: { draftId: DraftId }) {
  const gt = useGT();
  const [selection, update] = useIdeaSelection(draftId);
  if (!selection.length) return null;
  return (
    <ul className="mb-2 grid gap-1" data-desk-context="">
      {selection.map(({ idea, key }) => (
        <li
          key={key}
          className="flex min-w-0 items-start gap-2 rounded-lg border bg-card/60 px-2 text-sm"
        >
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer truncate px-1 py-2 text-foreground">
              <BookmarkIcon className="me-2 inline size-3.5 text-primary" />
              {idea.title}
            </summary>
            <p className="px-1 pb-2 whitespace-pre-wrap break-words text-secondary-label">
              {idea.source}
            </p>
          </details>
          <button
            type="button"
            className={cn(
              interactive,
              "my-1 grid size-7 shrink-0 place-items-center text-secondary-label",
            )}
            aria-label={gt`Remove ${{ title: idea.title }}`}
            onClick={() => update((items) => items.filter((item) => item.key !== key))}
          >
            <XIcon className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Suggestions({ ideas, draftId }: { ideas: readonly Idea[]; draftId: DraftId }) {
  const gt = useGT();
  const [history, save] = useIdeaHistory();
  const [selection, update] = useIdeaSelection(draftId);
  const [slots, setSlots] = useState<readonly Idea[]>([]);
  const now = Date.parse(useNowMinute() + ":00Z");
  const ordered = rankedIdeas(ideas, history, now);
  const visible = refillIdeas(ordered, slots);
  if (!visible.length) return null;
  return (
    <section className="pt-4" aria-label={gt`Suggestions`}>
      <h2 className="px-1 py-1 text-xs font-medium text-secondary-label">
        <T>Suggestions</T>
      </h2>
      <ul className="divide-y divide-border/70">
        {visible.map((idea, index) => {
          const selected = selection.some((item) => item.idea.id === idea.id);
          const label = selected
            ? gt`Remove from draft: ${{ title: idea.title }}`
            : gt`Add as context: ${{ title: idea.title }}`;
          return (
            <li className="flex min-w-0 items-center gap-1 py-0.5" key={idea.id}>
              <SharedTooltipTrigger
                label={idea.source}
                render={
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={selected}

                    className={cn(
                      interactive,
                      "flex min-h-9 min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1.5 text-start text-sm",
                      selected && "bg-accent/60",
                    )}
                    onClick={() =>
                      update((current) =>
                        current.some((v) => v.idea.id === idea.id)
                          ? current.filter((v) => v.idea.id !== idea.id)
                          : [...current, { idea, key: randomUUID() }],
                      )
                    }
                  >
                    <LayersIcon className={cn("size-4 shrink-0", tint[index])} />
                    <span className="min-w-0 flex-1 truncate">{idea.title}</span>
                    <span className="hidden max-w-1/3 truncate text-xs text-secondary-label sm:block">
                      {idea.group}
                    </span>
                    {selected ? (
                      <MinusIcon className="size-4 shrink-0" />
                    ) : (
                      <PlusIcon className="size-4 shrink-0 text-secondary-label" />
                    )}
                  </button>
                }
              />
              <SharedTooltipTrigger
                label={gt`Deprioritize`}
                render={
                  <button
                    type="button"
                    disabled={ordered.length <= 3}

                    aria-label={gt`Deprioritize ${{ title: idea.title }}`}
                    className={cn(
                      interactive,
                      "grid size-8 shrink-0 place-items-center text-secondary-label disabled:opacity-30",
                    )}
                    onClick={() => {
                      setSlots(refillIdeas(ordered, visible, idea.id));
                      save((current) => ({
                        ...current,
                        lowered: [
                          ...current.lowered.filter((item) => item.id !== idea.id),
                          { id: idea.id, at: Date.now() },
                        ],
                      }));
                    }}
                  >
                    <ChevronsDownIcon className="size-4" />
                  </button>
                }
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Pages({ pages }: { pages: Catalog["pages"] }) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const pinned = pages.filter((p) => p.pinned);
  const rest = pages.filter((p) => !p.pinned);
  const filtered = rest.filter((p) => p.title.toLowerCase().includes(query.trim().toLowerCase()));
  const pageLink = (page: Catalog["pages"][number]) => (
    <Link
      key={page.path}
      to="/home"
      search={{ page: page.path }}
      title={page.title}
      className={cn(
        interactive,
        "flex min-h-8 min-w-0 items-center gap-2 px-1.5 py-1 text-sm",
        !page.pinned && "text-xs text-secondary-label",
      )}
    >
      <FileTextIcon className={cn("size-4 shrink-0", page.pinned && "text-info-foreground")} />
      <span className="truncate">{page.title}</span>
    </Link>
  );
  return (
    <section className="mt-5 border-t pt-3">
      <Link
        className={cn(
          interactive,
          "inline-flex items-center gap-1 px-1 py-1.5 text-xs font-medium text-secondary-label",
        )}
        to="/home"
      >
        <T>My pages</T>
        <ArrowUpRightIcon className="size-3.5" />
      </Link>
      <div className="grid gap-x-2 sm:grid-cols-3">
        <Link
          to="/home"
          search={{ page: "tracker" }}
          className={cn(interactive, "flex min-h-8 min-w-0 items-center gap-2 px-1.5 py-1 text-sm")}
        >
          <DatabaseIcon className="size-4 shrink-0 text-success-foreground" />
          <span className="truncate">
            <T>Token tracker</T>
          </span>
        </Link>
        {pinned.map(pageLink)}
      </div>
      {rest.length ? (
        <>
          <div className="mt-3 flex items-center justify-between gap-3 px-1 text-xs text-secondary-label">
            <h2 className="font-medium">
              <T>One-offs</T>
            </h2>
            <label className="flex min-w-0 items-center gap-1 rounded-md px-1.5 focus-within:ring-inset focus-within:ring-1 focus-within:ring-ring">
              <SearchIcon className="size-3.5 shrink-0" />
              <input
                className="h-7 min-w-0 w-12 bg-transparent outline-hidden placeholder:text-secondary-label focus:w-32 not-placeholder-shown:w-32"
                type="search"
                aria-label={gt`Filter pages`}
                placeholder={gt`Filter`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          <div className="grid gap-x-2 sm:grid-cols-3">
            {(query ? filtered : filtered.slice(0, 3)).map(pageLink)}
            {!filtered.length && (
              <span className="px-1 py-2 text-xs text-secondary-label">
                <T>No matching pages</T>
              </span>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function DeskHome({
  draftId,
  environmentId,
}: {
  draftId: DraftId;
  environmentId: EnvironmentId;
}) {
  const catalog = useDeskCatalog();
  const local = useAtomValue(localEnvironmentIdAtom);
  const [prefs] = useWorkstreams();
  return (
    <div data-desk-home="" className="relative pb-12">
      {environmentId === local && <Suggestions ideas={catalog.ideas} draftId={draftId} />}
      <Pages pages={localPageUrl(prefs.home) ? catalog.pages : []} />
    </div>
  );
}
