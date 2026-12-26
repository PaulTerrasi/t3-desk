import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { formatModelSlugName } from "@t3tools/shared/model";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, EllipsisIcon, NetworkIcon, PinIcon } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectIconTintClassName } from "~/projectIconColors";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import type { SidebarProviderEntry } from "../sidebar/SidebarThreadRow";
import { ThreadGroupBranch } from "../sidebar/ThreadGroupBranch";
import { cn } from "~/lib/utils";
import { attentionReason, shortModel } from "../sidebar/attention";
import { reasonStyle } from "../sidebar/reasonStyle";
import { toggleId, useCollapsedReview, useExpandedAgents } from "./preferences";
import { type Team, shellKey } from "./review";
import { leaveReview, useBeginReview, useReviewSession } from "./reviewSession";
import { useReview } from "./useReview";

const line =
  "flex min-w-0 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-sm leading-4.5 hover:bg-sidebar-row-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring";
const accent = "text-info-foreground";
const countClass =
  "ms-auto inline-flex h-4.5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums";

export function FoldedCount({ team, multiple }: { team: Team; multiple: boolean }) {
  const gt = useGT();
  const { remaining, unavailable } = useReview(team);
  if (!remaining.length && !unavailable) return null;
  return (
    <span className="truncate text-xs font-normal text-info-foreground">
      {multiple ? <>{team.config.name} · </> : null}
      {unavailable ? gt`Review` : gt`${{ count: remaining.length }} to review`}
    </span>
  );
}

export function SwarmBlock({
  team,
  providers,
  outline,
  tint,
  activeKey,
  onOpen,
  onMenu,
}: {
  team: Team;
  providers: ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>;
  outline: { active: boolean; collapsed: boolean; members: readonly Thread[] } | undefined;
  tint: ProjectIconColor | undefined;
  activeKey: string | null;
  onOpen: (t: Thread) => void;
  onMenu: (t: Thread, point: { x: number; y: number }) => void;
}) {
  const gt = useGT();
  const { review, lead, agents, config } = team;
  const key = config.review;
  const last = outline?.collapsed || outline?.members.at(-1) === review;
  const [folded, fold] = useCollapsedReview();
  const [expanded, expand] = useExpandedAgents();
  const [showAll, setShowAll] = useState<boolean | null>(null);
  const [history, setHistory] = useState(false);
  const session = useReviewSession((s) => s.session);
  const begin = useBeginReview();
  const queueOpen = !folded.includes(key);
  const rosterOpen = expanded.includes(key);
  const { remaining, decisions, unavailable, closed, setClosed } = useReview(team);
  const done = decisions.filter((d) => closed.includes(d.id));
  const roster = [lead, ...agents];
  const busy = roster.filter(isThreadWorking).length;
  const reviewAttention = attentionReason(review);
  const reviewReason = reviewAttention ? reasonStyle(reviewAttention, gt) : null;
  const expandedList = showAll ?? remaining.slice(3).some((d) => session?.id === d.id);
  const visible = expandedList ? remaining : remaining.slice(0, 3);
  const menu = (e: MouseEvent, t: Thread) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    onMenu(t, { x: e.clientX || rect.right, y: e.clientY || rect.bottom });
  };
  const open = (t: Thread) => {
    leaveReview();
    onOpen(t);
  };
  const member = (t: Thread) => {
    const reason = attentionReason(t);
    const status = reason ? reasonStyle(reason, gt) : null;
    const active = activeKey === shellKey(t) && !session;
    const provider = providers
      .get(t.environmentId)
      ?.get(t.runtime?.providerInstanceId ?? t.modelSelection.instanceId);
    const model = provider?.models.find((m) => m.slug === t.modelSelection.model);
    const label = shortModel(
      model
        ? getTriggerDisplayModelName(model, provider?.driverKind)
        : formatModelSlugName(t.modelSelection.model),
    );
    return (
      <button
        type="button"
        key={shellKey(t)}
        className={cn(line, "gap-1.5", active && "bg-sidebar-row-active")}
        aria-current={active ? "page" : undefined}
        onClick={() => open(t)}
        onContextMenu={(e) => menu(e, t)}
      >
        {t.pinnedAt ? (
          <PinIcon
            aria-label={gt`Pinned`}
            className="size-3 shrink-0 fill-current text-info-foreground"
          />
        ) : null}
        {status ? (
          <span
            className={cn(
              "flex min-w-0 max-w-[46%] shrink-0 items-center gap-1 text-xs",
              status.color,
            )}
          >
            <status.Icon className="size-3.5 shrink-0" />
            <span className="truncate">{status.label}</span>
          </span>
        ) : isThreadWorking(t) ? (
          <span
            aria-label={gt`Working`}
            role="img"
            className="size-2 shrink-0 rounded-full border border-info-foreground bg-info-foreground/15"
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate">{t.title}</span>
        {t === lead ? (
          <span className="text-2xs font-medium text-info-foreground">
            <T>Lead</T>
          </span>
        ) : null}
        <span
          className={cn(
            "max-w-20 shrink-0 truncate text-2xs text-secondary-label",
            status ? "@max-[18rem]/team:hidden" : "@max-[12rem]/team:hidden",
          )}
        >
          {label}
        </span>
      </button>
    );
  };
  return (
    <li
      className={cn(
        "relative @container/team min-w-0 shrink-0 list-none ps-5",
        tint &&
          cn(
            "isolate before:absolute before:inset-x-0 before:-top-px before:bottom-0 before:-z-10",
            last && "before:rounded-b-md",
            projectIconTintClassName(tint),
          ),
      )}
      data-swarm={key}
    >
      <ThreadGroupBranch last={last} active={outline?.active} compact />
      <div
        className={cn(
          "sticky top-0 z-1 flex min-w-0 items-center rounded-md bg-sidebar surface-grain",
          tint &&
            cn(
              "before:pointer-events-none before:absolute before:inset-0 before:-z-10",
              projectIconTintClassName(tint),
            ),
        )}
      >
        <button
          type="button"
          data-sidebar-row={key}
          aria-label={gt`Open review thread for ${{ name: config.name }}`}

          className={cn(
            line,
            "flex-1 h-7.5 ps-3 font-medium",
            activeKey === key && !session && "bg-sidebar-row-hover",
          )}
          onClick={() => open(review)}
          onContextMenu={(e) => menu(e, review)}
        >
          <NetworkIcon className="size-3.5 shrink-0 text-secondary-label @max-[12rem]/team:hidden" />
          <span className="truncate">{config.name}</span>
          {review.pinnedAt ? (
            <PinIcon
              className="size-3 shrink-0 fill-current text-info-foreground"
              aria-label={gt`Pinned review thread`}
            />
          ) : null}
          {reviewReason ? (
            <span
              className={cn("ms-auto flex items-center gap-1 truncate text-xs", reviewReason.color)}
            >
              <reviewReason.Icon className="size-3 shrink-0" />
              {reviewReason.label}
            </span>
          ) : null}
        </button>
        <button
          className={cn(
            line,
            "w-auto shrink-0 gap-1 pe-1 text-xs font-medium",
            remaining.length > 0 && accent,
          )}
          type="button"
          aria-expanded={queueOpen}
          onClick={() => fold((prev) => toggleId(prev, key))}
        >
          <ChevronDownIcon className={cn("size-3", !queueOpen && "-rotate-90")} />
          <span className="@max-[14rem]/team:sr-only">
            <T>Review</T>
          </span>
          <span
            className={cn(
              countClass,
              remaining.length > 0 ? "bg-info-foreground/12" : "text-secondary-label",
            )}
          >
            {unavailable && !remaining.length ? "?" : remaining.length}
          </span>
        </button>
        <button
          type="button"
          aria-label={gt`Review thread actions`}
          className="shrink-0 rounded p-1 text-secondary-label hover:bg-sidebar-row-hover hover:text-foreground"
          onClick={(e) => menu(e, review)}
        >
          <EllipsisIcon className="size-4" />
        </button>
      </div>
      <div className="ms-3">
        {queueOpen && (
          <div className="min-w-0">
            {visible.map((d, i) => {
              const selected = session?.id === d.id;
              return (
                <button
                  type="button"
                  key={d.id}
                  className={cn(
                    line,
                    "items-start gap-1.5 pe-1.5",
                    selected
                      ? "bg-info-foreground/15 text-foreground"
                      : "text-sidebar-foreground/85",
                  )}
                  aria-current={selected ? "step" : undefined}
                  onClick={() => begin(team, d)}
                >
                  <span
                    className={cn(
                      "w-3.5 shrink-0 text-center text-xs leading-4.5 tabular-nums",
                      selected ? accent : "text-secondary-label",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="line-clamp-2 min-w-0 break-words">{d.question}</span>
                </button>
              );
            })}
            {remaining.length > 3 ? (
              <button
                type="button"
                className={cn(line, "ps-8 py-0.5 text-xs text-secondary-label")}
                aria-expanded={expandedList}
                onClick={() => setShowAll(!expandedList)}
              >
                {expandedList ? gt`Show fewer` : gt`Show all ${{ count: remaining.length }}`}
              </button>
            ) : null}
            {unavailable ? (
              <button
                type="button"
                className={cn(line, "ps-8 py-0.5 text-xs text-secondary-label")}
                onClick={() => open(review)}
              >
                <T>Check review thread</T>
              </button>
            ) : null}
            {!remaining.length && !unavailable && !done.length ? (
              <span className="block py-1 ps-8 text-xs text-secondary-label">
                <T>Nothing to review</T>
              </span>
            ) : null}
            {done.length > 0 ? (
              <button
                type="button"
                className={cn(line, "ps-8 py-0.5 text-xs text-secondary-label")}
                aria-expanded={history}
                onClick={() => setHistory(!history)}
              >{gt`${{ count: done.length }} settled`}</button>
            ) : null}
            {history &&
              done.map((d) => (
                <button
                  key={d.id}
                  type="button"

                  aria-label={gt`Reopen ${{ question: d.question }}`}
                  className={cn(line, "text-xs text-secondary-label")}
                  onClick={() => {
                    setClosed((prev) => prev.filter((id) => id !== d.id));
                    begin(team, d);
                  }}
                >
                  <CheckIcon className="size-3.5 shrink-0" />
                  <span className="truncate">{d.question}</span>
                </button>
              ))}
          </div>
        )}
        <button
          type="button"
          aria-expanded={rosterOpen}
          className={cn(line, "text-secondary-label")}
          onClick={() => expand((prev) => toggleId(prev, key))}
        >
          <ChevronDownIcon className={cn("size-3.5", !rosterOpen && "-rotate-90")} />
          <T>Agents</T>
          <span className="ms-auto truncate text-xs tabular-nums">
            {busy ? gt`${{ busy }} of ${{ count: roster.length }} working` : roster.length}
          </span>
        </button>
        <div className="ms-4">
          {roster
            .filter(
              (t) =>
                rosterOpen ||
                attentionReason(t) ||
                (!session && activeKey === shellKey(t) && !isThreadWorking(t)),
            )
            .map(member)}
        </div>
      </div>
    </li>
  );
}
