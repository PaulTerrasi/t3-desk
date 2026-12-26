import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { create } from "zustand";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";
import type { Decision, Team } from "./review";

export interface Session {
  readonly reviewKey: string;
  readonly id: string;
  readonly startedAt: number;
  readonly target: ScopedThreadRef;
  readonly sideKey?: string;
  readonly localMessageId?: string;
}

// Only an explicit queue selection enters review. Links, back and forward never resume it.
export const useReviewSession = create<{ session: Session | null }>(() => ({ session: null }));
export const leaveReview = () => useReviewSession.setState({ session: null });
export function useReviewNavigation() {
  const router = useRouter();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe to router departures even when the previous conversation remains mounted.
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ toLocation }) => {
        const current = useReviewSession.getState().session;
        if (current && !isThreadRoutePathname(toLocation.pathname, current.target)) leaveReview();
      }),
    [router],
  );
}
export function useBeginReview() {
  const router = useRouter();
  return (team: Team, decision: Decision) => {
    const target = scopeThreadRef(decision.target.environmentId, decision.target.id);
    const session = {
      reviewKey: team.config.review,
      id: decision.id,
      target,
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
  if (session && (session.sideKey ?? scopedThreadKey(session.target)) === key)
    useReviewSession.setState({ session: { ...session, localMessageId: messageId } });
}
