import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { cn } from "~/lib/utils";
import { quickReason } from "../sidebar/attention";
import { ThreadGroupBranch } from "../sidebar/ThreadGroupBranch";
import { reasonStyle } from "../sidebar/reasonStyle";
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
function Actions({ threads, onSelect }: Props) {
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
            className="relative grid w-full min-w-0 cursor-pointer gap-1 rounded-md ps-8 pe-2 py-1.5 text-left text-xs hover:bg-sidebar-row-hover"
          >
            <ThreadGroupBranch last={index === threads.length - 1} compact />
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
