import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { T } from "gt-react";
import { useWorkstreams } from "./preferences";

export function LeadBadge() {
  return (
    <span
      data-swarm-lead-badge=""
      className="shrink-0 rounded bg-sidebar-foreground/8 px-1.5 py-0.5 text-xs font-semibold text-sidebar-foreground"
    >
      <T>Lead</T>
    </span>
  );
}

export function ThreadLeadBadge({
  threadRef,
  groupId,
}: {
  threadRef: ScopedThreadRef;
  groupId: string;
}) {
  const [prefs] = useWorkstreams();
  const key = scopedThreadKey(threadRef);
  return prefs.swarms.some((s) => s.groupId === groupId && s.lead === key) ? <LeadBadge /> : null;
}
