import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell as Thread } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRouter } from "@tanstack/react-router";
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
import { isThreadRoutePathname } from "~/threadRoutes";
import type {
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";
import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useAutomaticReview } from "./preferences";
import { useSwarms } from "./registration";
import { hasReceipt, nextDecision, shellKey, type Team } from "./review";
import {
  bindDiscussion,
  existingDiscussion,
  type Session,
  useBeginReview,
  leaveReview,
  useReviewSession,
} from "./reviewSession";
import { LeadBadge } from "./LeadBadge";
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
  const swarms = useSwarms();
  const config = swarms.find((c) => c.review === props.session.reviewKey);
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
  const markReviewed = () => {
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
    markReviewed();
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

    const accepted = openDraft(
      "",
      (ref) =>
        isThreadRoutePathname(router.state.location.pathname, session.target) &&
        bindDiscussion(selected, ref),
    );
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
  const visible = !!valid && Boolean(parent) === sideVisible;
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    // Option-R can produce ® on a Mac. Match the physical key.
    if (
      !visible ||
      !event.metaKey ||
      !event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.code !== "KeyR" ||
      event.defaultPrevented ||
      event.isComposing ||
      document.visibilityState !== "visible" ||
      document.querySelector(
        '[role="dialog"],[role="menu"],[data-slot="popover-popup"],[role="listbox"]',
      ) ||
      (event.target instanceof Element &&
        event.target.closest(".xterm, .monaco-editor, .cm-editor")) ||
      !isThreadRoutePathname(router.state.location.pathname, session.target)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) markReviewed();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- intercept only the active review's shortcut, including inside its composer.
  useEffect(() => {
    if (!visible) return;
    const handle = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [visible]);
  if (!visible) return null;
  const previous = remaining[index - 1];
  const next = remaining[index + 1];
  return (
    <section
      aria-label={gt`Active review`}
      data-side-review={parent ? "" : undefined}
      data-opening-review={
        !parent &&
        openDraft &&
        session.discussion &&
        !session.sideKey &&
        (session.discussion === "requested" || opening)
          ? ""
          : undefined
      }
      className={cn(
        "flex shrink-0 items-center gap-0.5",
        !parent && "[-webkit-app-region:no-drag]",
        parent &&
          "drag-region @container/review h-[var(--workspace-topbar-height)] border-b bg-background px-4 wco:pr-(--workspace-native-controls-inset)",
        parent && COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
      )}
    >
      {parent ? (
        <div className="me-auto flex min-w-0 items-center gap-2 px-1 text-sm font-medium">
          <MessagesSquareIcon className="size-3.5 shrink-0 text-secondary-label" aria-hidden />
          <span className="shrink-0 text-secondary-label">
            <T>Side chat</T>
          </span>
          <span className="text-secondary-label" aria-hidden>
            /
          </span>
          {shellKey(current.target) === shellKey(team.lead) ? <LeadBadge /> : null}
          <span className="truncate">{current.target.title}</span>
        </div>
      ) : null}
      <div className="flex shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]">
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
        <Popover open={picker} onOpenChange={pick}>
          <PopoverTrigger
            render={<Button variant="ghost" size="xs" />}
            aria-label={gt`Browse review queue`}
          >
            <span className="tabular-nums" aria-live="polite">
              <span className="@max-[30rem]/review:sr-only">
                <T>Review</T>{" "}
              </span>
              {index + 1} / {remaining.length}
            </span>
            <ChevronDownIcon className="size-3" />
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
            {!parent && (current.viaLead || session.discussion) ? (
              <Button
                size="xs"
                className="mt-2"
                variant="outline"
                disabled={opening || !openDraft}
                onClick={() => {
                  pick(false);
                  discuss();
                }}
              >
                <MessagesSquareIcon /> {opening ? gt`Opening side chat…` : gt`Discuss in side chat`}
              </Button>
            ) : !parent || thread.latestUserMessageAt ? (
              <SendDecision {...{ team, session, current, thread, messages }} />
            ) : null}
          </PopoverPopup>
        </Popover>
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
        <SharedTooltipTrigger
          label={gt`Mark reviewed · ⌥⌘R`}
          side="bottom"
          render={
            <Button
              size="xs"
              variant="outline"
              className="ms-1.5"
              aria-label={gt`Mark reviewed`}
              aria-keyshortcuts="Alt+Meta+R"
              aria-description={gt`Only this request will be marked reviewed. Option Command R.`}
              onClick={markReviewed}
            >
              <CheckIcon />
              <span className="@max-[22rem]/review:sr-only">
                <T>Mark reviewed</T>
              </span>
            </Button>
          }
        />
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Leave review`}
          onClick={leaveReview}
        >
          <XIcon />
        </Button>
      </div>
    </section>
  );
}
