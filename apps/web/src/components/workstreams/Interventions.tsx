import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { T, useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { quickReason } from "../sidebar/attention";
import { ThreadGroupBranch } from "../sidebar/ThreadGroupBranch";
import { reasonBadge, reasonStyle } from "../sidebar/reasonStyle";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { shellKey, type Team } from "./review";

export function collectInterventions(threads: readonly Thread[], teams: ReadonlyMap<string, Team>) {
  const seen = new Set<string>();
  return threads
    .flatMap((t) => {
      const team = teams.get(shellKey(t));
      return team ? [t, team.lead, ...team.agents] : [t];
    })
    .filter((t) => {
      if (seen.has(shellKey(t)) || !quickReason(t)) return false;
      seen.add(shellKey(t));
      return true;
    });
}
interface Props {
  threads: readonly Thread[];
  onSelect: (t: Thread) => void;
}
function Actions({ threads, onSelect, withGroup = false }: Props & { withGroup?: boolean }) {
  const gt = useGT();
  return (
    <>
      {threads.map((t, index) => {
        const reason = quickReason(t);
        if (!reason) return null;
        const action = reasonStyle(reason, gt);
        return (
          <button
            type="button"
            key={shellKey(t)}
            onClick={() => onSelect(t)}
            className={cn(
              "relative @container/desk-row grid w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)] gap-0.5 rounded-md px-2 py-1 text-left text-xs hover:bg-sidebar-row-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
              withGroup ? "py-2" : "h-7.5 ps-8",
            )}
          >
            {!withGroup ? <ThreadGroupBranch last={index === threads.length - 1} compact /> : null}
            {withGroup ? (
              <span className="truncate text-secondary-label">
                {t.group?.name ?? gt`Ungrouped`}
              </span>
            ) : null}
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={reasonBadge(action)}>{action.label}</span>
              <span className="min-w-0 truncate text-sm text-sidebar-foreground">{t.title}</span>
            </span>
          </button>
        );
      })}
    </>
  );
}
export function FoldedInterventions(props: Props) {
  if (!props.threads.length) return null;
  return (
    <li className="min-w-0 list-none" data-interventions="">
      <Actions {...props} />
    </li>
  );
}
export function QuickActions({ threads, onSelect }: Props) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  if (!threads.length) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md bg-warning/10 px-2.5 text-sm text-warning-foreground hover:bg-warning/15 aria-expanded:bg-warning/15 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
        aria-label={gt`Needs you, ${{ count: threads.length }} waiting`}
      >
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-current @max-[13rem]/workstream:hidden"
        />
        <span className="truncate font-semibold">
          <T>Needs you</T>
        </span>
        <span className="min-w-4.5 rounded bg-warning/15 px-1 text-center text-xs font-semibold tabular-nums">
          {threads.length}
        </span>
        <ChevronDownIcon aria-hidden className="size-3 opacity-70 @max-[14rem]/workstream:hidden" />
      </PopoverTrigger>
      <PopoverPopup className="w-[min(21rem,90vw)]" align="start">
        <h3 className="mb-1 ps-2 text-sm font-medium">
          <T>Needs you</T>
        </h3>
        <div className="max-h-80 overflow-y-auto">
          <Actions
            threads={threads}
            withGroup
            onSelect={(t) => {
              setOpen(false);
              onSelect(t);
            }}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}
