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
