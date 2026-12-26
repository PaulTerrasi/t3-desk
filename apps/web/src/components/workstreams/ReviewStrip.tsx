import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Link, useRouter } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MessagesSquareIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { composerDraftHasNonPromptContent, useComposerDraftStore } from "~/composerDraftStore";
import { cn } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import { threadContextReference } from "~/lib/composerContextRecords";
import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useAutomaticReview, useWorkstreams } from "./preferences";
import { hasReceipt, nextDecision, shellKey, type Team } from "./review";
import {
  bindDiscussion,
  existingDiscussion,
  type Session,
  useBeginReview,
  leaveReview,
  useReviewSession,
} from "./reviewSession";
import { SendDecision } from "./SendDecision";
import { useReview } from "./useReview";

interface ReviewProps {
  thread: Thread;
  messages: readonly OrchestrationV2ConversationMessage[];
  runs: readonly OrchestrationV2Run[];
  parent: ScopedThreadRef | null;
  focusComposer: () => void;
  opening: boolean;
  openDraft: ((text: string, ready: (ref: ScopedThreadRef) => boolean) => boolean) | null;
}

export function ReviewStrip(props: ReviewProps) {
  const session = useReviewSession((s) => s.session);
  if (!session) return null;
  const key = shellKey(props.thread);
  const target = scopedThreadKey(session.target);
  if (
    props.parent
      ? session.sideKey !== key || target !== scopedThreadKey(props.parent)
      : target !== key
  )
    return null;
  return <ActiveReview key={session.id} {...props} session={session} />;
}

function ActiveReview(props: ReviewProps & { session: Session }) {
  const [prefs] = useWorkstreams();
  const config = prefs.swarms.find((c) => c.review === props.session.reviewKey);
  const shells = useQuietThreadShells();
  if (!config) return null;
  const now = new Date(props.session.startedAt).toISOString();
  const group = shells.filter(
    (t) =>
      t.group?.id === config.groupId &&
      t.archivedAt === null &&
      t.settledOverride !== "settled" &&
      !effectiveSnoozed(t, { now }),
  );
  const review = group.find((t) => shellKey(t) === config.review);
  const lead = group.find((t) => shellKey(t) === config.lead);
  if (!review || !lead) return null;
  const agents = group.filter((t) => config.agents.includes(shellKey(t)));
  return <ReviewControls {...props} team={{ config, review, lead, agents }} />;
}

function ReviewControls({
  session,
  team,
  parent,
  thread,
  messages,
  runs,
  opening,
  focusComposer,
  openDraft,
}: ReviewProps & { session: Session; team: Team }) {
  const gt = useGT();
  const router = useRouter();
  const begin = useBeginReview();
  const [picker, pick] = useState(false);
  const [automatic, setAutomatic] = useAutomaticReview();
  const { remaining, closed, setClosed, unavailable } = useReview(team);
  const index = remaining.findIndex((d) => d.id === session.id);
  const current = remaining[index];
  const valid = current && shellKey(current.target) === scopedThreadKey(session.target);
  const sideVisible = useRightPanelStore((state) => {
    if (!session.sideKey) return false;
    const surface = selectActiveRightPanelSurface(state.byThreadKey, session.target);
    return (
      surface?.kind === "thread" &&
      scopedThreadKey(scopeThreadRef(session.target.environmentId, surface.threadId)) ===
        session.sideKey
    );
  });
  const following = nextDecision(remaining, session.id, closed);
  const settle = () => {
    if (
      !valid ||
      session !== useReviewSession.getState().session ||
      !isThreadRoutePathname(router.state.location.pathname, session.target)
    )
      return;
    setClosed((prev) => (prev.includes(session.id) ? prev : [...prev.slice(-999), session.id]));
    if (following) begin(team, following);
    else leaveReview();
  };
  const confirmed =
    !!valid &&
    automatic &&
    !unavailable &&
    (session.sideKey
      ? !!parent && shellKey(thread) === session.sideKey
      : !current.viaLead && !session.discussion && !parent) &&
    hasReceipt(
      messages,
      runs.find((r) => r.id === thread.latestRun?.runId),
      current.token,
      session.localMessageId,
    );
  const onReceipt = useEffectEvent(() => {
    if (
      document.visibilityState !== "visible" ||
      document.querySelector('[role="dialog"],[role="menu"]')
    )
      return;
    if (parent) {
      const surface = selectActiveRightPanelSurface(
        useRightPanelStore.getState().byThreadKey,
        parent,
      );
      if (surface?.kind !== "thread" || surface.threadId !== thread.id) return;
    }
    const drafts = useComposerDraftStore.getState();
    for (const ref of [session.target, scopeThreadRef(thread.environmentId, thread.id)]) {
      const draft = drafts.getComposerDraft(ref);
      if (draft?.prompt?.trim() || composerDraftHasNonPromptContent(draft)) return;
    }
    settle();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advance the router once for a live acknowledgement in the visible review, never from an inactive panel.
  useEffect(() => {
    if (confirmed) onReceipt();
  }, [confirmed]);
  const discuss = () => {
    if (
      !valid ||
      parent ||
      !openDraft ||
      opening ||
      useReviewSession.getState().session !== session ||
      !isThreadRoutePathname(router.state.location.pathname, session.target)
    )
      return;
    const selected: Session = { ...session, discussion: "manual" };
    const previous = existingDiscussion(session.id, session.target);
    if (previous) {
      useReviewSession.setState({ session: selected });
      bindDiscussion(selected, previous);
      useRightPanelStore.getState().openThread(session.target, previous.threadId);
      return;
    }

    const records = new Map<string, ReturnType<typeof threadContextRecord>>();
    const mention = (target: Thread) => {
      const ref = scopeThreadRef(target.environmentId, target.id);
      if (target.environmentId !== session.target.environmentId)
        return formatThreadLink(ref, target.title);
      const record = threadContextRecord(ref, target.title);
      records.set(record.contextId, record);
      return formatInlineContextReference(threadContextReference(record));
    };
    const topics = current.related.map(({ thread: t }) => mention(t)).join(" ");
    const review = mention(team.review);
    const lead = mention(team.lead);
    const prompt = [
      current.question,
      current.note,
      topics,
      gt`When I decide, send my choice for ${{ id: current.code }} in ${{ review }} back to ${{ lead }} once.`,
    ]
      .filter(Boolean)
      .join("\n");
    const accepted = openDraft(prompt + "\n\n", (ref) => {
      if (
        !isThreadRoutePathname(router.state.location.pathname, session.target) ||
        !bindDiscussion(selected, ref)
      )
        return false;
      useComposerDraftStore
        .getState()
        .addThreadContexts(ref, [...records.values()], { appendReference: false });
      return true;
    });
    if (accepted) useReviewSession.setState({ session: selected });
  };
  const openSelected = useEffectEvent(discuss);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- consume the selection once its destination's native side chat is ready.
  useEffect(() => {
    if (valid && !parent && session.discussion === "requested" && !opening && openDraft)
      openSelected();
  }, [session, valid, parent, opening, openDraft]);

  const focusDiscussion = useEffectEvent(() => {
    const latest = useReviewSession.getState().session;
    if (
      latest !== session ||
      !sideVisible ||
      !valid ||
      document.visibilityState !== "visible" ||
      document.querySelector('[role="dialog"],[role="menu"]')
    )
      return;
    focusComposer();
  });
  const focusRequest = parent && sideVisible && !session.localMessageId && valid ? session : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focus only the newly selected side composer after its native panel mounts.
  useEffect(() => {
    if (!focusRequest) return;
    const frame = requestAnimationFrame(() => focusDiscussion());
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);
  if (!valid) return null;
  if (parent)
    return (
      <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
        <span className="truncate text-xs text-secondary-label">
          {team.config.name} · <T>Review</T>
        </span>
        <SendDecision {...{ team, session, current, thread, messages }} />
      </div>
    );
  const previous = remaining[index - 1];
  const next = remaining[index + 1];
  return (
    <section
      aria-label={gt`Active review`}
      className="@container/review shrink-0 border-b bg-card/60"
    >
      <div className="mx-auto grid max-w-4xl gap-2 px-4 py-3 @xl/review:px-6">
        <div className="flex flex-wrap items-center gap-1">
          <Popover open={picker} onOpenChange={pick}>
            <PopoverTrigger
              render={<Button variant="ghost" size="xs" />}
              aria-label={gt`Browse review queue`}
            >
              <span className="flex min-w-0 items-center gap-1.5 text-info-foreground">
                <span className="max-w-32 truncate">{team.config.name}</span>
                <span aria-hidden>·</span>
                <span>{gt`Review ${{ position: index + 1 }} of ${{ count: remaining.length }}`}</span>
                <ChevronDownIcon className="size-3" />
              </span>
            </PopoverTrigger>
            <PopoverPopup align="start" className="w-88">
              <div className="grid max-h-80 gap-1 overflow-y-auto">
                {remaining.map((d, i) => (
                  <button
                    type="button"
                    key={d.id}
                    className={cn(
                      "flex items-baseline gap-3 rounded-md p-2 text-left text-sm hover:bg-accent",
                      i === index && "bg-accent",
                    )}
                    onClick={() => {
                      pick(false);
                      begin(team, d);
                    }}
                  >
                    <span className="text-xs text-secondary-label tabular-nums">{i + 1}</span>
                    <span>{d.question}</span>
                  </button>
                ))}
              </div>
              <label className="mt-2 flex items-center gap-2 border-t pt-3 text-xs">
                <input
                  type="checkbox"
                  checked={automatic}
                  onChange={(e) => setAutomatic(e.target.checked)}
                />
                <T>Advance when the agent clears a decision</T>
              </label>
            </PopoverPopup>
          </Popover>
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={gt`Previous decision`}
            disabled={!previous}
            onClick={() => {
              if (previous) begin(team, previous);
            }}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="ghost-muted"
            size="icon-xs"
            aria-label={gt`Next decision`}
            disabled={!next}
            onClick={() => {
              if (next) begin(team, next);
            }}
          >
            <ChevronRightIcon />
          </Button>
          <div className="ms-auto flex items-center gap-1.5">
            {sideVisible ? null : current.viaLead || session.discussion ? (
              <Button
                size="xs"
                variant="outline"
                disabled={opening || !openDraft}
                onClick={discuss}
              >
                <MessagesSquareIcon />
                {opening ? gt`Opening side chat…` : gt`Discuss in side chat`}
              </Button>
            ) : (
              <SendDecision {...{ team, session, current, thread, messages }} />
            )}
            <Button size="xs" variant="default" aria-label={gt`Settle decision`} onClick={settle}>
              <CheckIcon />
              <T>Settle</T>
            </Button>
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`Leave review`}
              onClick={leaveReview}
            >
              <XIcon />
            </Button>
          </div>
        </div>
        <div className="min-w-0 ps-1.5">
          <h2 className="text-lg font-medium tracking-tight text-pretty" aria-live="polite">
            {current.question}
          </h2>
          {current.note || current.related.length ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-secondary-label">
              <span>{current.note}</span>
              {current.related.map(({ thread: t, label }) => (
                <Link
                  key={shellKey(t)}
                  to="/$environmentId/$threadId"
                  params={buildThreadRouteParams(scopeThreadRef(t.environmentId, t.id))}
                  className="text-xs text-info-foreground hover:underline"
                >
                  {label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
