import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useDeskCatalog } from "./deskSuggestions";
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
  liveCredits,
} from "./allowance";
import { useLimitProfile } from "./preferences";

type Summary = ReturnType<typeof allowanceSummary>[number];
function allowanceColor(left: number | null, pace: Summary["pace"]) {
  if (left === null) return "text-secondary-label";
  if (left <= 10) return "text-error-foreground";
  if (pace === "ahead" || left <= 20) return "text-warning-foreground";
  return pace === "under" ? "text-success-foreground" : "text-info-foreground";
}

function RemainingRing({ left, ring }: { left: number | null; ring: Summary["ring"] }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      className="size-[1.45rem] shrink-0 @max-[15rem]/usage:size-[1.18rem]"
    >
      <circle cx="10" cy="10" r="8" className={left === 0 ? "opacity-50" : "opacity-20"} />
      {left === null ? (
        <path d="M 6 14 L 14 6" strokeWidth="1.5" />
      ) : left > 0 && ring ? (
        <circle
          cx="10"
          cy="10"
          r="8"
          pathLength="100"
          transform={`rotate(${ring.startDegrees - 90} 10 10)`}
          strokeDasharray={left === 100 ? undefined : `${left} 100`}
        />
      ) : null}
      {ring && ring.tickDegrees !== null && (
        <g transform={`rotate(${ring.tickDegrees} 10 10)`}>
          <path d="M10 0v4" className="stroke-background" strokeOpacity=".65" strokeWidth={2} />
          <path d="M10 0v4" className="stroke-foreground" strokeWidth={1} />
        </g>
      )}
      {ring?.initial && (
        <text
          x="10"
          y="10"
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          stroke="none"
          fontSize="8"
          fontWeight="600"
        >
          {ring.initial}
        </text>
      )}
    </svg>
  );
}

function PlanRows({ summary, now, single }: { summary: Summary; now: number; single?: boolean }) {
  const rows = single ? summary.rows : summary.allRows;
  const gt = useGT();
  if (!rows.length)
    return (
      <p className="py-1 text-xs text-secondary-label">
        <T>No current reading</T>
      </p>
    );
  return (
    <div className="space-y-3">
      {rows.map((row, index) => {
        const { window: w, left, ring } = row;
        const before = rows.slice(0, index);
        const reset = left === null ? null : resetDistance(w.resetsAt, now);
        const credits =
          left === null ||
          before.some((item) => item.accountKey === row.accountKey && item.left !== null)
            ? null
            : liveCredits(row.credits, now);
        const family =
          row.family === "3p" ? gt`Claude & GPT` : row.family === "gemini" ? gt`Gemini` : "";
        const duplicate = rows.some(
          (other) =>
            other.key !== row.key &&
            other.accountKey === row.accountKey &&
            other.family === row.family &&
            other.window.kind === w.kind,
        );
        const kind = duplicate
          ? w.label
          : w.kind === "session"
            ? gt`Session`
            : w.kind === "weekly"
              ? gt`Week`
              : w.kind === "monthly"
                ? gt`Month`
                : w.label;
        const account = row.ordinal === null ? "" : gt`Account ${{ n: row.ordinal }}`;
        const color = allowanceColor(left, row.pace);
        return (
          <div key={row.key} className="grid gap-1 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {[account, family, kind].filter(Boolean).join(" · ")}
              </span>
              <span className={cn("font-medium", color)}>{formatRemaining(left)}</span>
            </div>
            <div
              role="img"
              aria-label={
                left === null
                  ? gt`No current reading`
                  : gt`${{ left: formatRemaining(left) }} remaining`
              }
              className="relative h-1.5 rounded-full bg-foreground/15"
            >
              {left !== null && (
                <div
                  className={cn("h-full rounded-full bg-current", color)}
                  style={{ width: left + "%" }}
                />
              )}
              {ring?.tickDegrees != null && (
                <SharedTooltipTrigger
                  label={gt`${{ time: formatRemaining(100 - ring.tickDegrees / 3.6) }} of the time left`}
                  render={
                    <div
                      className="absolute -top-0.5 h-2.5 w-0.5 -translate-x-px rounded-full bg-foreground ring-1 ring-background/70"
                      style={{ left: 100 - ring.tickDegrees / 3.6 + "%" }}
                    />
                  }
                />
              )}
            </div>
            <div className="flex flex-wrap justify-between gap-x-2 text-2xs text-secondary-label">
              <SharedTooltipTrigger
                label={reset && w.resetsAt ? new Date(w.resetsAt).toLocaleString() : null}
                disabled={!reset}
                render={
                  <span>
                    {left === null ? gt`Unavailable` : reset ? gt`Resets in ${{ reset }}` : null}
                  </span>
                }
              />
              {row.daily !== null && (
                <span>{gt`${{ budget: formatRemaining(row.daily) }} per day`}</span>
              )}
            </div>
            {credits && (
              <span className="text-xs text-secondary-label">
                {gt`Saved resets ${{ count: credits.count }}`}
                {credits.expires ? gt` · Expires in ${{ time: credits.expires }}` : null}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function displayName(bucket: Summary["bucket"], google: string) {
  return bucket === "Antigravity" ? google : bucket;
}

function LimitDetails({
  summary,
  now,
  close,
  owner,
}: {
  summary: Summary;
  now: number;
  close: () => void;
  owner: string;
}) {
  const gt = useGT();
  return (
    <>
      <div className="flex items-center gap-1.5 pt-1 pb-3">
        <h3 className={cn("text-sm font-semibold", allowanceColor(summary.minimum, summary.pace))}>
          {displayName(summary.bucket, gt`Google`)}
        </h3>
        <span className="text-xs text-secondary-label">{owner}</span>
        <Link
          to="/usage"
          search={{ view: "limits" }}
          onClick={close}
          aria-label={gt`Open usage`}
          className="ms-auto inline-flex items-center gap-0.5 rounded-sm py-0.5 text-xs text-secondary-label hover:text-foreground focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <T>Usage</T>
          <ChevronRightIcon className="size-3.5" />
        </Link>
      </div>
      <div className="max-h-80 overflow-y-auto px-0.5 pb-2">
        <PlanRows summary={summary} now={now} single />
      </div>
    </>
  );
}

function LimitButton({
  owner,
  summary,
  now,
  compact,
}: {
  owner: string;
  summary: Summary;
  now: number;
  compact: boolean;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { minimum } = summary;
  const bucket = displayName(summary.bucket, gt`Google`);
  const left = formatRemaining(minimum);
  const detail = minimum === null ? gt`No current reading` : gt`${{ left }} left`;
  const name = [owner, bucket, detail].join(", ");
  const color = allowanceColor(minimum, summary.pace);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SharedTooltipTrigger
        label={name}
        disabled={open}
        render={
          <PopoverTrigger
            aria-label={name}
            aria-description={summary.ring?.label}
            render={
              <button
                type="button"
                className="flex min-w-0 items-center justify-center gap-1 rounded-md py-1 text-2xs hover:bg-sidebar-row-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring aria-expanded:bg-sidebar-row-hover"
              />
            }
          >
            <span className={cn("flex shrink-0 items-center justify-center", color)}>
              <RemainingRing left={minimum} ring={summary.ring} />
            </span>
            {!compact && (
              <span className="grid min-w-0 text-left leading-tight @max-[16rem]/usage:hidden">
                <span className={cn("truncate", color)}>{bucket}</span>
                <span className={cn("font-medium tabular-nums", color)}>{left}</span>
              </span>
            )}
          </PopoverTrigger>
        }
      />
      <PopoverPopup side="top" align="start" padding="compact" className="w-[min(18rem,90vw)]">
        {open ? (
          <LimitDetails owner={owner} summary={summary} now={now} close={() => setOpen(false)} />
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}

function useLimits() {
  const gt = useGT();
  const entries = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const host = useAtomValue(localEnvironmentIdAtom);
  const [profile] = useLimitProfile();
  const { personalHost } = useDeskCatalog();
  const now = Date.parse(useNowMinute() + ":00Z");
  const read = (id: typeof host) =>
    localReadings(entries, id, id !== null && entries.get(id)?.connection.phase === "connected");
  const groups = [
    {
      owner: profile === "cursor" ? gt`Work` : gt`Personal`,
      plans: allowanceSummary(read(host), now, profile),
    },
  ];
  // Only the explicitly assigned peer can supply personal readings. Never pick a fallback.
  if (profile === "cursor" && personalHost && personalHost !== host) {
    const peer = [...entries.keys()].find((id) => id === personalHost) ?? null;
    groups.push({ owner: gt`Personal`, plans: allowanceSummary(read(peer), now, "personal") });
  }
  return { now, groups };
}

export function LimitOverview() {
  const gt = useGT();
  const { now, groups } = useLimits();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both px-5 pt-3 pb-6">
      <div className="mx-auto grid w-full max-w-4xl items-start gap-6 md:grid-flow-col md:auto-cols-fr">
        {groups.map(({ owner, plans }) => (
          <section key={owner} className="min-w-0">
            <h2 className="py-2 text-xs font-semibold text-secondary-label">{owner}</h2>
            {plans.map((summary) => (
              <div className="border-t py-4" key={summary.bucket}>
                <h3
                  className={cn(
                    "pb-2 text-sm font-medium",
                    allowanceColor(summary.minimum, summary.pace),
                  )}
                >
                  {displayName(summary.bucket, gt`Google`)}
                </h3>
                <PlanRows summary={summary} now={now} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function Limits() {
  const gt = useGT();
  const { now, groups } = useLimits();
  const compact = groups.length > 1;
  return (
    <div
      role="group"
      aria-label={gt`Remaining plan limits`}
      className="@container/usage flex w-full min-w-0 items-stretch gap-1.5 border-t border-sidebar-border/70 pt-1 [-webkit-app-region:no-drag]"
    >
      {groups.map(({ owner, plans }, index) => (
        <div
          key={owner}
          role="group"
          aria-label={owner}
          className={cn(
            "grid min-w-0 items-center",
            index > 0 && "border-s border-sidebar-border ps-1.5",
          )}
          style={{
            flex: plans.length,
            gridTemplateColumns: "repeat(" + plans.length + ", minmax(0, 1fr))",
          }}
        >
          {plans.map((summary) => (
            <LimitButton
              key={summary.bucket}
              owner={owner}
              summary={summary}
              now={now}
              compact={compact}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function AllowanceStrip() {
  const { isMobile } = useSidebarMobile();
  return isMobile ? null : <Limits />;
}
