import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { formatModelSlugName } from "@t3tools/shared/model";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, EllipsisIcon, PinIcon } from "lucide-react";
import { useState, type MouseEvent } from "react";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectIconTintClassName } from "~/projectIconColors";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import type { SidebarProviderEntry } from "../sidebar/SidebarThreadRow";
import { ThreadGroupBranch } from "../sidebar/ThreadGroupBranch";
import { cn } from "~/lib/utils";
import { attentionReason, shortModel } from "../sidebar/attention";
import { reasonStyle } from "../sidebar/reasonStyle";
import { toggleId, useCollapsedSwarms, useExpandedAgents } from "./preferences";
import { type Team, shellKey } from "./review";
import { leaveReview, useBeginReview, useReviewSession } from "./reviewSession";
import { useReview } from "./useReview";

const line =
  "flex min-w-0 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-sm leading-4.5 hover:bg-sidebar-row-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring";
const accent = "text-info-foreground";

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
  const [folded, fold] = useCollapsedSwarms();
  const [expanded, expand] = useExpandedAgents();
  const [showAll, setShowAll] = useState(false);
  const [history, setHistory] = useState(false);
  const session = useReviewSession((s) => s.session);
  const begin = useBeginReview();
  const swarmOpen = !folded.includes(key);
  const rosterOpen = expanded.includes(key);
  const { remaining, decisions, unavailable, closed, setClosed } = useReview(team);
  const done = decisions.filter((d) => closed.includes(d.id));
  const reviewAttention = attentionReason(review);
  const reviewReason = reviewAttention ? reasonStyle(reviewAttention, gt) : null;
  // Preview the decision being discussed, even after jumping ahead in the thread.
  const previewIndex = Math.max(
    0,
    remaining.findIndex((d) => session?.id === d.id),
  );
  const visible = showAll ? remaining : remaining.slice(previewIndex, previewIndex + 1);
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
    const isLead = t === lead;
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
        data-swarm-lead={isLead || undefined}
        className={cn(
          line,
          "@container/desk-row gap-1.5 @max-[13rem]/team:gap-1 @max-[13rem]/team:px-1",
          isLead && "min-h-8 font-medium",
          isLead && status && "flex-wrap",
          active && "bg-sidebar-row-active",
        )}
        aria-current={active ? "page" : undefined}
        onClick={() => open(t)}
        onContextMenu={(e) => menu(e, t)}
      >
        {isLead ? (
          <span className="shrink-0 rounded bg-sidebar-foreground/8 px-1.5 py-0.5 text-xs font-semibold text-sidebar-foreground">
            <T>Lead</T>
          </span>
        ) : null}
        {status ? (
          <span
            className={cn(
              "flex min-w-0 max-w-[48%] shrink-0 items-center gap-1 text-xs",
              status.color,
            )}
          >
            <status.Icon className="size-3.5 shrink-0" />
            <span className="truncate">{status.label}</span>
          </span>
        ) : null}
        <span
          className={cn(
            "min-w-0 flex-1",
            isLead ? "line-clamp-2 wrap-anywhere @min-[14rem]/team:line-clamp-1" : "truncate",
            isLead && status && "@max-[16rem]/team:order-last @max-[16rem]/team:basis-full",
          )}
        >
          {t.title}
        </span>
        {t.pinnedAt ? (
          <PinIcon
            aria-label={gt`Pinned`}
            className="size-3 shrink-0 fill-current text-info-foreground/80"
          />
        ) : null}
        <span
          className={cn(
            "max-w-20 shrink-0 truncate text-2xs font-normal text-secondary-label",
            status ? "@max-[18rem]/team:hidden" : "@max-[14rem]/team:hidden",
          )}
        >
          {label}
        </span>
        {!status && isThreadWorking(t) ? (
          <span
            aria-label={gt`Working`}
            role="img"
            className="size-2 shrink-0 rounded-full border border-info-foreground bg-info-foreground/15"
          />
        ) : null}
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
          "group/swarm-title sticky top-0 z-1 flex min-w-0 items-center rounded-md bg-sidebar surface-grain",
          tint &&
            cn(
              "before:pointer-events-none before:absolute before:inset-0 before:-z-10",
              projectIconTintClassName(tint),
            ),
        )}
      >
        <button
          type="button"
          className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-secondary-label hover:bg-sidebar-row-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          aria-label={
            swarmOpen
              ? gt`Collapse ${{ name: config.name }} swarm`
              : gt`Expand ${{ name: config.name }} swarm`
          }
          aria-expanded={swarmOpen}
          onClick={() => fold((prev) => toggleId(prev, key))}
        >
          <ChevronDownIcon className={cn("size-3.5", !swarmOpen && "-rotate-90")} />
        </button>
        <button
          type="button"
          data-sidebar-row={key}
          aria-label={gt`Open review thread for ${{ name: config.name }}`}
          className={cn(
            line,
            "h-7.5 flex-1 gap-1.5 ps-0.5 pe-1 font-medium",
            activeKey === key && !session && "bg-sidebar-row-hover",
          )}
          onClick={() => open(review)}
          onContextMenu={(e) => menu(e, review)}
        >
          <span className="truncate">{config.name}</span>
          {review.pinnedAt ? (
            <PinIcon
              className="size-3 shrink-0 fill-current text-info-foreground/80"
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
        {!swarmOpen && remaining.length > 0 && !reviewReason ? (
          <span className="shrink-0 px-1 text-xs text-info-foreground">
            <span className="@max-[13rem]/team:sr-only">
              {gt`${{ count: remaining.length }} to review`}
            </span>
            <span aria-hidden className="@min-[13rem]/team:hidden">
              {remaining.length}
            </span>
          </span>
        ) : null}
        <button
          type="button"
          aria-label={gt`Review thread actions`}
          className="shrink-0 rounded p-1 text-secondary-label hover:bg-sidebar-row-hover hover:text-foreground not-any-pointer-coarse:opacity-0 group-hover/swarm-title:opacity-100 group-focus-within/swarm-title:opacity-100"
          onClick={(e) => menu(e, review)}
        >
          <EllipsisIcon className="size-4" />
        </button>
      </div>
      {swarmOpen && (
        <div className="ms-4 @max-[13rem]/team:ms-1">
          {member(lead)}
          <div className="mb-1 min-w-0 space-y-0.5">
            <div className="flex min-h-6 items-center justify-between gap-1 ps-2 text-xs text-secondary-label">
              <span className="font-medium">
                <T>Review</T>
              </span>
              {remaining.length > 1 ? (
                <button
                  type="button"
                  aria-expanded={showAll}
                  className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 hover:bg-sidebar-row-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll ? gt`Show one` : gt`Show all ${{ count: remaining.length }}`}
                  <ChevronDownIcon className={cn("size-3", showAll && "rotate-180")} />
                </button>
              ) : null}
            </div>
            {visible.map((d, i) => {
              const selected = session?.id === d.id;
              return (
                <button
                  type="button"
                  key={d.id}
                  className={cn(
                    line,
                    "items-start gap-2 px-2 py-2 leading-5",
                    selected ? "bg-info-foreground/12 text-foreground" : "text-sidebar-foreground",
                  )}
                  aria-current={selected ? "step" : undefined}
                  onClick={() => begin(team, d)}
                >
                  <span
                    className={cn(
                      "w-4 shrink-0 text-center text-xs leading-5 tabular-nums",
                      selected ? accent : "text-secondary-label",
                    )}
                  >
                    {(showAll ? i : previewIndex) + 1}
                  </span>
                  <span className="line-clamp-3 min-w-0 wrap-anywhere">{d.question}</span>
                </button>
              );
            })}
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
              >{gt`${{ count: done.length }} reviewed`}</button>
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
          {agents.length ? (
            <button
              type="button"
              aria-expanded={rosterOpen}
              className={cn(
                line,
                "w-auto gap-1 px-1.5 text-xs text-secondary-label @max-[13rem]/team:px-0.5",
              )}
              onClick={() => expand((prev) => toggleId(prev, key))}
            >
              <ChevronDownIcon className={cn("size-3", !rosterOpen && "-rotate-90")} />
              <T>Agents</T>
              <span className="tabular-nums @max-[12rem]/team:sr-only">{agents.length}</span>
            </button>
          ) : null}
          <div className="ms-4 @max-[13rem]/team:ms-1">
            {agents
              .filter(
                (t) =>
                  rosterOpen ||
                  attentionReason(t) ||
                  (!session && activeKey === shellKey(t) && !isThreadWorking(t)),
              )
              .map(member)}
          </div>
        </div>
      )}
    </li>
  );
}
