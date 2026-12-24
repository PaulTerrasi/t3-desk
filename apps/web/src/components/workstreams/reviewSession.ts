import {
  parseScopedThreadKey,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRouter } from "@tanstack/react-router";
import { rosterKey, useConfirmedDissolution } from "./registration";
import { useEffect, useLayoutEffect } from "react";
import { create } from "zustand";
import { readThreadShell } from "~/state/entities";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { isAppModalPage } from "../sidebar/mainAppLocation";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";
import type { Decision, Team } from "./review";

export interface Session {
  readonly request: {
    readonly source: ScopedThreadRef;
    readonly title: string;
    readonly code: string;
    readonly question: string;
    readonly note: string;
    readonly related: readonly { ref: ScopedThreadRef; label: string }[];
  };
  readonly reviewKey: string;
  readonly rosterKey: string;
  readonly leadId: string;
  readonly id: string;
  readonly startedAt: number;
  readonly target: ScopedThreadRef;
  readonly discussion?: "requested" | "manual";
  readonly sideKey?: string;
  readonly localMessageId?: string;
}

// Keep a separate discussion per decision within this window. The native panel
// owns the draft, tab and history. A closed, unused tab may already be deleted.
const discussionKey = (id: string) => `t3code:desk:discussion:v1:${id}`;
const volatileDiscussions = new Map<string, ScopedThreadRef>();

export function existingDiscussion(id: string, target: ScopedThreadRef) {
  let ref = volatileDiscussions.get(id);
  if (!ref) {
    try {
      const saved = sessionStorage.getItem(discussionKey(id));
      if (saved) ref = parseScopedThreadKey(saved) ?? undefined;
    } catch {
      return null;
    }
  }
  if (!ref || ref.environmentId !== target.environmentId) return null;
  const shell = readThreadShell(ref);
  return shell &&
    !shell.archivedAt &&
    !shell.deletedAt &&
    shell.lineage.sideChat &&
    shell.lineage.parentThreadId === target.threadId
    ? ref
    : null;
}

export function bindDiscussion(session: Session, ref: ScopedThreadRef) {
  if (useReviewSession.getState().session !== session) return false;
  try {
    sessionStorage.setItem(discussionKey(session.id), scopedThreadKey(ref));
    volatileDiscussions.delete(session.id);
  } catch {
    volatileDiscussions.set(session.id, ref);
  }
  useReviewSession.setState({ session: { ...session, sideKey: scopedThreadKey(ref) } });
  return true;
}

// Only an explicit queue selection enters review. Links, back and forward never resume it.
export const useReviewSession = create<{ session: Session | null }>(() => ({ session: null }));
function hideDiscussion() {
  const { session } = useReviewSession.getState();
  if (!session?.sideKey) return;
  const panels = useRightPanelStore.getState();
  const surface = selectActiveRightPanelSurface(panels.byThreadKey, session.target);
  if (
    surface?.kind === "thread" &&
    scopedThreadKey(scopeThreadRef(session.target.environmentId, surface.threadId)) ===
      session.sideKey
  ) {
    // Hide the panel without closing the tab, which would discard an unused side chat.
    panels.close(session.target);
  }
}
export function leaveReview() {
  hideDiscussion();
  useReviewSession.setState({ session: null });
}

// Keep the draft entirely user-authored. Quote the selected request on the first
// explicit reply, since the fork inherits the worker's history, not the review thread.
export function withReviewQuote(key: string | null, text: string) {
  const session = useReviewSession.getState().session;
  if (!session?.sideKey || session.sideKey !== key || session.localMessageId) return text;
  const { source, title, code, question, note, related } = session.request;
  const quote = [
    `${formatThreadLink(source, title)} · ${code}`,
    question,
    note,
    related.map(({ ref, label }) => formatThreadLink(ref, label)).join(" "),
  ]
    .filter(Boolean)
    .map((line) => `> ${line}`)
    .join("\n");
  return `${quote}\n\n${text}`;
}
export function useReviewNavigation() {
  const session = useReviewSession((s) => s.session);
  const dissolved = useConfirmedDissolution(
    session?.rosterKey,
    session?.leadId,
    session?.reviewKey,
  );
  // A confirmed dissolution ends only the queue selection. Keep both the
  // conversation and any open discussion draft exactly where they are.
  useLayoutEffect(() => {
    if (session && dissolved && useReviewSession.getState().session === session) {
      useReviewSession.setState({ session: null });
    }
  }, [session, dissolved]);
  const router = useRouter();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe to router departures even when the previous conversation remains mounted.
  useEffect(
    () =>
      // Closing an app modal may step back through a different thread before
      // restoring its opener. Only the resolved destination leaves review.
      router.subscribe("onResolved", ({ toLocation }) => {
        const current = useReviewSession.getState().session;
        if (
          current &&
          !isAppModalPage(toLocation.pathname) &&
          !isThreadRoutePathname(toLocation.pathname, current.target)
        )
          leaveReview();
      }),
    [router],
  );
}
export function useBeginReview() {
  const router = useRouter();
  return (team: Team, decision: Decision) => {
    const target = scopeThreadRef(decision.target.environmentId, decision.target.id);
    if (useReviewSession.getState().session?.id !== decision.id) hideDiscussion();
    const session: Session = {
      request: {
        source: scopeThreadRef(team.review.environmentId, team.review.id),
        title: team.review.title,
        code: decision.code,
        question: decision.question,
        note: decision.note,
        related: decision.related.map(({ thread, label }) => ({
          ref: scopeThreadRef(thread.environmentId, thread.id),
          label,
        })),
      },
      reviewKey: team.config.review,
      rosterKey: rosterKey(team.review),
      leadId: team.lead.id,
      id: decision.id,
      target,
      // Snapshot the choice. A run starting while someone types must never move their focus.
      ...(isThreadWorking(decision.target) || existingDiscussion(decision.id, target)
        ? { discussion: "requested" as const }
        : {}),
      startedAt: Date.now(),
    };
    useReviewSession.setState({ session });
    if (!isThreadRoutePathname(router.state.location.pathname, target)) {
      void router
        .navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(target) })
        .catch(() => {
          if (useReviewSession.getState().session === session) leaveReview();
        });
    }
  };
}

// Bind a potential receipt only to a message this composer actually submitted during
// the current decision. A replay from another tab or another client cannot advance it.
export function recordReviewSend(key: string, messageId: string) {
  const { session } = useReviewSession.getState();
  if (
    session &&
    (!session.discussion || session.sideKey) &&
    (session.sideKey ?? scopedThreadKey(session.target)) === key
  )
    useReviewSession.setState({ session: { ...session, localMessageId: messageId } });
}
