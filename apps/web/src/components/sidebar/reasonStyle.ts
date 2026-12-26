import { cn } from "~/lib/utils";
import type { useGT } from "gt-react";
import {
  CircleAlertIcon,
  CirclePauseIcon,
  ClipboardListIcon,
  FilePenLineIcon,
  MessageCircleIcon,
  ShieldCheckIcon,
  TimerIcon,
  UnplugIcon,
} from "lucide-react";
import type { AttentionReason } from "./attention";

const error = "text-error-foreground";

export function reasonStyle(reason: AttentionReason, gt: ReturnType<typeof useGT>) {
  const warm = "text-warning-foreground";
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
    case "private":
      return { label: gt`Private input`, Icon: ShieldCheckIcon, color: warm };
    case "signin":
      return { label: gt`Sign in`, Icon: ShieldCheckIcon, color: warm };
    case "permission":
      return { label: gt`Access denied`, Icon: ShieldCheckIcon, color: error };
    case "provider":
      return { label: gt`Provider error`, Icon: CircleAlertIcon, color: error };
    case "failed":
      return { label: gt`Run failed`, Icon: CircleAlertIcon, color: error };
  }
}

// A single reading position for the reason, even under a folded workstream.
export function reasonBadge(action: ReturnType<typeof reasonStyle>) {
  return cn(
    "inline-block max-w-[65%] shrink-0 truncate rounded px-1.5 py-0.5 text-xs font-semibold leading-4 @max-[13rem]/desk-row:px-1 @max-[13rem]/desk-row:text-2xs",
    action.color,
    action.color === error ? "bg-error/10" : "bg-warning/12",
  );
}
