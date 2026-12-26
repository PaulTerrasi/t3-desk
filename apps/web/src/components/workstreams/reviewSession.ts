import {
  parseScopedThreadKey,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { create } from "zustand";
import { readThreadShell } from "~/state/entities";
import { isAppModalPage } from "../sidebar/mainAppLocation";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";
import type { Decision, Team } from "./review";

export interface Session {
  readonly reviewKey: string;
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
export const leaveReview = () => useReviewSession.setState({ session: null });
export function useReviewNavigation() {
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
    const session: Session = {
      reviewKey: team.config.review,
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
