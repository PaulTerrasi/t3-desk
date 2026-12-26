import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import {
  CircleAlertIcon,
  CirclePauseIcon,
  ClipboardListIcon,
  FilePenLineIcon,
  InboxIcon,
  LayersIcon,
  MessageCircleIcon,
  ShieldCheckIcon,
  TimerIcon,
  UnplugIcon,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { inboxReply } from "~/state/inboxReply";
import { useEnvironmentQuery } from "~/state/query";
import type { AttentionReason, InboxSection } from "./attention";

export function InboxSwitch({
  active,
  count,
  onSelect,
}: {
  active: boolean;
  count: number;
  onSelect: (value: boolean) => void;
}) {
  const gt = useGT();
  return (
    <div
      role="group"
      aria-label={gt`Thread view`}
      className="@container/desk-switch mx-1 mt-1 mb-1 flex rounded-lg bg-sidebar-control-surface/65 p-0.5"
    >
      {([true, false] as const).map((inbox) => {
        const Icon = inbox ? InboxIcon : LayersIcon;
        return (
          <button
            key={String(inbox)}
            type="button"
            aria-pressed={active === inbox}
            onClick={() => onSelect(inbox)}
            className={cn(
              "flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active === inbox
                ? "bg-sidebar-row-active text-sidebar-foreground shadow-xs"
                : "text-sidebar-muted-foreground hover:text-sidebar-foreground",
            )}
          >
            <Icon aria-hidden className="size-3.5 @max-[14rem]/desk-switch:hidden" />
            {inbox ? gt`Inbox` : gt`All threads`}
            {inbox && !active && count > 0 ? (
              <span className="font-semibold text-warning-foreground tabular-nums">{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function InboxHeading({ section, count }: { section: InboxSection; count: number }) {
  const gt = useGT();
  const title = {
    needs: gt`Needs you`,
    replies: gt`New replies`,
    pins: gt`Pinned`,
    current: gt`Open thread`,
  }[section];
  return (
    <li
      className="flex h-9 items-center gap-2 px-2.5 pt-1 text-xs font-medium text-sidebar-muted-foreground"
      role="presentation"
    >
      <h3>{title}</h3>
      <span className="h-px flex-1 bg-sidebar-border" />
      {section === "current" ? null : <span className="tabular-nums">{count}</span>}
    </li>
  );
}

export function reasonStyle(reason: AttentionReason, gt: ReturnType<typeof useGT>) {
  const warm = "text-warning-foreground";
  const error = "text-error-foreground";
  switch (reason) {
    case "edit":
      return { label: gt`Approve edit`, Icon: FilePenLineIcon, color: warm };
    case "command":
      return { label: gt`Approve command`, Icon: ShieldCheckIcon, color: warm };
    case "read":
      return { label: gt`Allow file access`, Icon: ShieldCheckIcon, color: warm };
    case "approval":
      return { label: gt`Review request`, Icon: ShieldCheckIcon, color: warm };
    case "input":
      return { label: gt`Reply needed`, Icon: MessageCircleIcon, color: warm };
    case "request":
      return { label: gt`Guest request`, Icon: MessageCircleIcon, color: warm };
    case "action":
      return { label: gt`Action needed`, Icon: CircleAlertIcon, color: warm };
    case "plan":
      return { label: gt`Review plan`, Icon: ClipboardListIcon, color: warm };
    case "limit":
      return { label: gt`Usage limit`, Icon: TimerIcon, color: error };
    case "interrupted":
      return { label: gt`Interrupted`, Icon: CirclePauseIcon, color: error };
    case "connection":
      return { label: gt`Connection lost`, Icon: UnplugIcon, color: error };
    case "permission":
      return { label: gt`Access denied`, Icon: ShieldCheckIcon, color: error };
    case "provider":
      return { label: gt`Provider error`, Icon: CircleAlertIcon, color: error };
    case "failed":
      return { label: gt`Run failed`, Icon: CircleAlertIcon, color: error };
  }
}

export function ReplyLine({ thread }: { thread: Thread }) {
  const run = thread.latestRun;
  const { data } = useEnvironmentQuery(
    run
      ? inboxReply({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, runId: run.runId },
        })
      : null,
  );
  if (!data) return null;
  return (
    <span
      dir="auto"
      className="mt-0.5 line-clamp-2 text-xs leading-4.5 break-words text-sidebar-muted-foreground"
    >
      {data}
    </span>
  );
}
