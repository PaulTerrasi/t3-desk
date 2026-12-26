import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { T, useGT } from "gt-react";
import { ArrowUpRightIcon, CheckIcon } from "lucide-react";
import { useState } from "react";
import { newMessageId, randomUUID } from "~/lib/utils";
import { readThreadShell } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import type { OrchestrationV2ConversationMessage } from "@t3tools/contracts/orchestrationV2";
import { useAtomCommand } from "~/state/use-atom-command";
import { useDeliveries } from "./preferences";
import { useLeadHolds } from "./useReview";
import { Button } from "../ui/button";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { shellKey, type Decision, type Team } from "./review";
import { type Session, useReviewSession } from "./reviewSession";

export function SendDecision({
  team,
  session,
  current,
  thread,
  messages,
}: {
  team: Team;
  session: Session;
  current: Decision;
  thread: Thread;
  messages: readonly OrchestrationV2ConversationMessage[];
}) {
  const gt = useGT();
  const [ticket, setTicket] = useState("");
  const open = !!ticket;
  const setOpen = (v: boolean) => setTicket(v ? randomUUID() : "");
  const holds = useLeadHolds(team.lead, ticket);
  const [ledger, save] = useDeliveries();
  const key = JSON.stringify([current.id, team.config.lead]);
  const delivery = ledger.find((row) => row.key === key);
  const confirm = useAtomCommand(threadEnvironment.confirmSideChatTurn, { reportFailure: false });
  const record = (messageId: string, confirmed: boolean) =>
    save((before) => [
      ...before.filter((row) => row.key !== key).slice(-499),
      { key, messageId, confirmed },
    ]);
  const [summary, setSummary] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const discussion = scopeThreadRef(thread.environmentId, thread.id);
  const leadRef = scopeThreadRef(team.lead.environmentId, team.lead.id);
  const link = formatThreadLink(discussion, thread.title);
  const busy =
    !!team.lead.runtime &&
    ["queued", "running", "starting", "preparing", "waiting"].includes(team.lead.runtime.status);
  if (thread.lineage.sideChat === true && !thread.latestUserMessageAt)
    return (
      <span className="text-xs text-secondary-label">
        <T>Send a reply here first</T>
      </span>
    );
  if (delivery && !delivery.confirmed && !open) {
    return (
      <Button
        variant="outline"
        size="xs"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          try {
            const result = await confirm({
              environmentId: leadRef.environmentId,
              input: { threadId: leadRef.threadId, messageId: MessageId.make(delivery.messageId) },
            });
            if (result._tag === "Success" && result.value) record(delivery.messageId, true);
            else setFailed(true);
          } finally {
            setPending(false);
          }
        }}
      >
        {failed ? gt`Check lead’s thread` : gt`Check delivery`}
      </Button>
    );
  }
  if (delivery?.confirmed)
    return (
      <span role="status" className="flex shrink-0 items-center gap-1 text-xs text-secondary-label">
        <CheckIcon className="size-3" />
        <T>Sent to lead</T>
      </span>
    );
  const send = async () => {
    const lead = readThreadShell(leadRef);
    if (
      pending ||
      delivery ||
      holds !== false ||
      !lead ||
      lead.archivedAt ||
      lead.group?.id !== team.config.groupId ||
      lead.settledOverride === "settled" ||
      useReviewSession.getState().session !== session ||
      team.config.lead !== scopedThreadKey(leadRef) ||
      shellKey(thread) === team.config.lead
    ) {
      setFailed(true);
      return;
    }
    const text = [`${current.token} · ${current.question}`, summary.trim(), link]
      .filter(Boolean)
      .join("\n\n");
    const messageId = newMessageId();
    record(messageId, false);
    setPending(true);
    try {
      const result = await start({
        environmentId: lead.environmentId,
        input: {
          commandId: CommandId.make(randomUUID()),
          threadId: lead.id,
          message: { messageId, role: "user", text, attachments: [] },
          runtimeMode: lead.runtimeMode,
          interactionMode: lead.interactionMode,
          dispatchMode: "queue",
          createdAt: new Date().toISOString(),
          resendAfterSocketLoss: false,
        },
      });
      if (result._tag === "Failure") {
        setFailed(true);
        return;
      }
      record(messageId, true);
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (pending) return;
        if (v) {
          const reply = messages.findLast(
            (m) =>
              m.role === "user" &&
              !m.senderThreadId &&
              !m.linkedSender &&
              !m.scheduledTaskId &&
              m.createdBy === "user" &&
              m.id === session.localMessageId,
          );
          setSummary(reply?.text ?? "");
          setFailed(false);
        }
        setOpen(v);
      }}
    >
      <PopoverTrigger render={<Button variant="outline" size="xs" />}>
        <ArrowUpRightIcon />
        <T>Send to lead</T>
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-88">
        <div className="grid gap-3 text-sm">
          <h3 className="font-medium">{gt`Send to ${{ title: team.lead.title }}`}</h3>
          <p>
            <span className="text-xs text-secondary-label">{current.token} · </span>
            {current.question}
          </p>
          <textarea
            rows={3}
            className="w-full resize-y rounded-md border bg-background p-2 outline-none focus:ring-1 focus:ring-inset focus:ring-ring"
            aria-label={gt`Decision note`}
            placeholder={gt`Optional note for the lead`}
            value={summary}
            disabled={pending}
            onChange={(e) => setSummary(e.target.value)}
          />
          <p className="truncate text-xs text-info-foreground">{gt`Link to ${{ title: thread.title }}`}</p>
          <p className="text-xs leading-relaxed text-secondary-label">
            <T>Use this only if the agent has not returned your decision.</T>{" "}
            {busy
              ? gt`Queues a message from you after the lead’s current run. Media stays in the original thread.`
              : gt`Starts a turn with this message from you. Media stays in the original thread.`}
          </p>
          {holds ? (
            <p role="alert" className="text-xs text-warning-foreground">
              <T>The lead has paused messages. Check the queue before sending.</T>
            </p>
          ) : null}
          {failed ? (
            <p role="alert" className="text-xs text-error-foreground">
              <T>Send unconfirmed. Check the lead’s thread before retrying.</T>
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost-muted"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              <T>Cancel</T>
            </Button>
            <Button
              size="sm"
              disabled={pending || failed || !!delivery || holds !== false}
              onClick={() => void send()}
            >
              {busy ? gt`Queue message` : gt`Send message`}
            </Button>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
