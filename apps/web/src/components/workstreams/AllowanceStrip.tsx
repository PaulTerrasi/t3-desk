import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { environmentPresentations } from "~/state/presentation";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { useSidebarMobile } from "../ui/sidebar";
import {
  allowanceSummary,
  formatRemaining,
  localReadings,
  resetDistance,
  urgency,
} from "./allowance";
import { useLimitProfile } from "./preferences";

type Summary = ReturnType<typeof allowanceSummary>[number];
const tone = {
  normal: "text-foreground",
  low: "text-warning-foreground dark:saturate-150",
  critical: "text-error-foreground dark:saturate-200",
  unknown: "text-secondary-label",
};

function RemainingRing({ left, large = false }: { left: number | null; large?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={large ? 1.55 : 2.25}
      className={cn(
        large
          ? "size-[4.5rem]"
          : "size-[1.375rem] shrink-0 @max-[19rem]/usage:size-[1.125rem] @max-[16rem]/usage:size-4 @max-[14.5rem]/usage:size-3.5",
        left === null ? "text-secondary-label" : urgency(left) === "normal" && "text-foreground/75",
      )}
    >
      <circle cx="10" cy="10" r="8" className={left === 0 ? "opacity-50" : "opacity-20"} />
      {left === null ? (
        !large && <path d="M 6 14 L 14 6" strokeWidth="1.5" />
      ) : left > 0 ? (
        <circle
          cx="10"
          cy="10"
          r="8"
          pathLength="100"
          transform="rotate(-90 10 10)"
          strokeDasharray={`${left} 100`}
        />
      ) : null}
    </svg>
  );
}

function LimitDetails({
  summary,
  now,
  close,
}: {
  summary: Summary;
  now: number;
  close: () => void;
}) {
  const gt = useGT();
  const { rows, minimum, family } = summary;
  const bucket = summary.bucket === "Other" ? gt`Other` : summary.bucket;
  return (
    <>
      <div className="flex items-center gap-1.5 pt-1 pb-2">
        <h3 className="text-sm font-semibold">{bucket}</h3>
        <span className="text-xs text-secondary-label">
          {family === "gemini" ? gt`Gemini` : family === "3p" ? gt`Claude & GPT` : gt`remaining`}
        </span>
        <Link
          to="/usage"
          onClick={close}
          aria-label={gt`Open token tracker`}
          className="ms-auto inline-flex items-center gap-0.5 rounded-sm py-0.5 text-xs text-secondary-label hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <T>Tracker</T>
          <ChevronRightIcon className="size-3.5" />
        </Link>
      </div>
      {minimum === null ? (
        <p className="pb-2 text-xs text-secondary-label">
          <T>No current reading</T>
        </p>
      ) : (
        <div className="flex max-h-[54vh] flex-wrap justify-evenly gap-y-3 overflow-y-auto pb-2">
          {rows.map(({ key, window: w, left }) => {
            const reset = left === null ? null : resetDistance(w.resetsAt, now);
            const duplicate = rows.some((r) => r.key !== key && r.window.kind === w.kind);
            const label = duplicate
              ? w.label
              : w.kind === "session"
                ? gt`Session`
                : w.kind === "weekly"
                  ? gt`Week`
                  : w.label;
            return (
              <div key={key} className="flex w-1/2 flex-col items-center gap-0.5 text-center">
                <div className={cn("relative grid place-items-center", tone[urgency(left)])}>
                  <RemainingRing left={left} large />
                  <span className="absolute text-base font-semibold tabular-nums">
                    {formatRemaining(left)}
                  </span>
                </div>
                <span className="max-w-full px-1 text-xs font-medium text-pretty wrap-anywhere">
                  {label}
                </span>
                <span className="text-2xs tabular-nums text-secondary-label">
                  {left === null ? gt`Unavailable` : reset ? gt`Resets in ${{ reset }}` : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function LimitButton({ summary, now }: { summary: Summary; now: number }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { minimum } = summary;
  const bucket = summary.bucket === "Other" ? gt`Other` : summary.bucket;
  const left = formatRemaining(minimum);
  const level = urgency(minimum);
  const name =
    minimum === null ? gt`${{ bucket }}, no current reading` : gt`${{ bucket }}, ${{ left }} left`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={name}
        render={
          <button
            type="button"
            className={cn(
              "flex min-w-0 items-center justify-center rounded-md px-0.5 py-1 @max-[15rem]/usage:px-0 text-2xs focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
              tone[level],
              level === "critical"
                ? "bg-error/10 hover:bg-error/15 aria-expanded:bg-error/15"
                : "hover:bg-sidebar-row-hover aria-expanded:bg-sidebar-row-hover",
            )}
          />
        }
      >
        <span className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-1.5 text-left leading-3.5 @max-[19rem]/usage:gap-x-1 @max-[18rem]/usage:justify-items-center @max-[14.5rem]/usage:flex @max-[14.5rem]/usage:flex-col">
          <span className="row-span-2 @max-[18rem]/usage:row-span-1 @max-[18rem]/usage:row-start-2">
            <RemainingRing left={minimum} />
          </span>
          <span
            className={cn(
              "max-w-full truncate @max-[18rem]/usage:col-span-2",
              level === "critical" ? "font-medium" : "text-secondary-label",
            )}
          >
            {bucket}
          </span>
          <span
            className={cn(
              "text-xs leading-3.5 tabular-nums",
              level === "critical" ? "font-bold" : "font-medium",
            )}
          >
            {left}
          </span>
        </span>
      </PopoverTrigger>
      <PopoverPopup side="top" align="start" padding="compact" className="w-[min(17rem,90vw)]">
        {open ? <LimitDetails summary={summary} now={now} close={() => setOpen(false)} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

function Limits() {
  const gt = useGT();
  const entries = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const host = useAtomValue(localEnvironmentIdAtom);
  const readings = localReadings(
    entries,
    host,
    host !== null && entries.get(host)?.connection.phase === "connected",
  );
  const [profile] = useLimitProfile();
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return (
    <div
      role="group"
      aria-label={gt`Remaining plan limits`}
      className={cn(
        "@container/usage -mb-2 grid gap-0.5 border-t border-sidebar-border/70 px-1 pt-1 [-webkit-app-region:no-drag]",
        profile === "cursor" ? "grid-cols-4" : "grid-cols-[1fr_0.92fr_1.22fr]",
      )}
    >
      {allowanceSummary(readings, now, profile).map((summary) => (
        <LimitButton key={summary.bucket} summary={summary} now={now} />
      ))}
    </div>
  );
}

export function AllowanceStrip() {
  const { isMobile } = useSidebarMobile();
  return isMobile ? null : <Limits />;
}
