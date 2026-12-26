import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { T, useGT } from "gt-react";
import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { quickReason } from "../sidebar/attention";
import { ThreadGroupBranch } from "../sidebar/ThreadGroupBranch";
import { reasonStyle } from "../sidebar/reasonStyle";
import { Button } from "../ui/button";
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
        const { label, color, Icon } = reasonStyle(reason, gt);
        return (
          <button
            type="button"
            key={shellKey(t)}
            onClick={() => onSelect(t)}
            className={cn(
              "relative grid w-full min-w-0 cursor-pointer gap-1 rounded-md px-2 py-1.5 text-left text-xs hover:bg-sidebar-row-hover",
              !withGroup && "ps-8",
            )}
          >
            {!withGroup ? <ThreadGroupBranch last={index === threads.length - 1} compact /> : null}
            {withGroup ? (
              <span className="truncate text-secondary-label">
                {t.group?.name ?? gt`Ungrouped`}
              </span>
            ) : null}
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("flex shrink-0 items-center gap-1.5 font-medium", color)}>
                <Icon className="size-3.5" />
                {label}
              </span>
              <span className="truncate text-sidebar-foreground/85">{t.title}</span>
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
        render={<Button variant="ghost-muted" size="xs" />}
        aria-label={gt`Quick actions, ${{ count: threads.length }} waiting`}
      >
        <span className="flex items-center gap-1 text-warning-foreground tabular-nums">
          <CircleAlertIcon className="size-3.5" />
          {threads.length}{" "}
          <span className="@max-[14rem]/workstream:hidden">
            {threads.length === 1 ? gt`quick action` : gt`quick actions`}
          </span>
        </span>
      </PopoverTrigger>
      <PopoverPopup className="w-80" align="end">
        <h3 className="mb-1 ps-2 text-sm font-medium">
          <T>Quick actions</T>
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
