import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { T, useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { toggleId, useCollapsedSwarms, useExpandedAgents } from "./preferences";
import type { Team } from "./review";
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

export function SwarmBlock({ team, onOpen }: { team: Team; onOpen: (t: Thread) => void }) {
  const gt = useGT();
  const { review, agents, config } = team;
  const key = config.review;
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
  const previewIndex = Math.max(
    0,
    remaining.findIndex((d) => session?.id === d.id),
  );
  const visible = showAll ? remaining : remaining.slice(previewIndex, previewIndex + 1);
  const open = (t: Thread) => {
    leaveReview();
    onOpen(t);
  };
  return (
    <li className="min-w-0 list-none py-0.5 ps-5 pe-1" data-swarm={key}>
      <div className="flex min-w-0 items-center gap-1 text-xs text-secondary-label">
        <button
          type="button"
          aria-expanded={swarmOpen}
          onClick={() => fold((prev) => toggleId(prev, key))}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded px-1 py-1 hover:bg-sidebar-row-hover"
          aria-label={
            swarmOpen
              ? gt`Collapse ${{ name: config.name }} swarm`
              : gt`Expand ${{ name: config.name }} swarm`
          }
        >
          <ChevronDownIcon className={cn("size-3 shrink-0", !swarmOpen && "-rotate-90")} />
          <span className="truncate font-medium">{config.name}</span>
          {remaining.length ? (
            <span className="shrink-0 text-info-foreground">{gt`${{ count: remaining.length }} to review`}</span>
          ) : null}
        </button>
        {swarmOpen && agents.length > 0 && (
          <button
            type="button"
            aria-expanded={rosterOpen}
            onClick={() => expand((prev) => toggleId(prev, key))}
            className="flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-1 hover:bg-sidebar-row-hover"
          >
            <ChevronDownIcon className={cn("size-3 shrink-0", !rosterOpen && "-rotate-90")} />
            <span className="truncate">
              <T>Workers</T>
            </span>
            <span className="tabular-nums">{agents.length}</span>
          </button>
        )}
      </div>
      {swarmOpen && (remaining.length > 0 || unavailable || done.length > 0) && (
        <div className="min-w-0">
          <div className="flex min-h-5 items-center justify-between gap-1 ps-2 text-xs text-secondary-label">
            <span className="font-medium">
              <T>Review</T>
            </span>
            {remaining.length > 1 ? (
              <button
                type="button"
                aria-expanded={showAll}
                className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-sidebar-row-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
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
                  "items-start gap-1.5 px-2 py-1 leading-5",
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
      )}
    </li>
  );
}
