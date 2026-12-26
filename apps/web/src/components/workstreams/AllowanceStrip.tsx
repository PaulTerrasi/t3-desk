import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { T, useGT, useLocale } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { environmentPresentations } from "~/state/presentation";
import { Popover, PopoverTrigger, PopoverPopup } from "../ui/popover";
import { useSidebarMobile } from "../ui/sidebar";
import { allowanceReadings, allowanceSummary, formatRemaining } from "./allowance";

type Summary = ReturnType<typeof allowanceSummary>[number];

function LimitDetails({ summary, close }: { summary: Summary; close: () => void }) {
  const gt = useGT();
  const locale = useLocale();
  const { rows, minimum, partial } = summary;
  const bucket = summary.bucket === "Other" ? gt`Other` : summary.bucket;
  const asDate = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const time = (value: string | undefined) =>
    value && Number.isFinite(Date.parse(value)) ? asDate.format(Date.parse(value)) : null;
  const accounts = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = accounts.get(row.accountKey) ?? [];
    group.push(row);
    accounts.set(row.accountKey, group);
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2 pb-1.5 font-medium">
        <h3>{bucket}</h3>
        <span className="text-xs tabular-nums text-secondary-label">
          {minimum === null
            ? gt`No current reading`
            : gt`Lowest · ${{ amount: formatRemaining(minimum) }} left`}
        </span>
      </div>
      {partial ? (
        <p className="pb-2 text-xs text-secondary-label">
          <T>Only current readings count. Some limits are unavailable.</T>
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="py-2 text-xs text-secondary-label">
          <T>No limits reported by a connected account.</T>
        </p>
      ) : null}
      <div className="max-h-[min(54vh,24rem)] overflow-y-auto">
        {[...accounts].map(([id, entries]) => {
          const first = entries[0]!;
          const checked = time(first.checkedAt);
          return (
            <section key={id} className="border-t py-2.5">
              <h4 className="mb-1.5 flex min-w-0 items-baseline gap-1.5 text-xs font-medium">
                <span className="truncate">{first.account}</span>
                <span className="ms-auto shrink-0 max-w-[50%] truncate text-secondary-label">
                  {gt`via ${{ machine: first.machine }}`}
                </span>
              </h4>
              {entries.map((r) => {
                const reset = time(r.window.resetsAt);
                return (
                  <div
                    key={r.key}
                    className="grid grid-cols-[1fr_3.5rem_1.85fr] items-baseline gap-1 py-0.5 text-xs"
                  >
                    <span className="break-words">{r.window.label}</span>
                    <span
                      className={cn(
                        "text-right font-medium tabular-nums",
                        r.left !== null && r.left === minimum && "text-info-foreground",
                      )}
                    >
                      {formatRemaining(r.left)}
                    </span>
                    <span className="truncate text-right text-secondary-label">
                      {r.left === null
                        ? r.connected
                          ? gt`Out of date`
                          : gt`Offline`
                        : reset
                          ? gt`Resets ${{ reset }}`
                          : gt`No reset reported`}
                    </span>
                  </div>
                );
              })}
              {checked ? (
                <p className="mt-1.5 text-2xs text-secondary-label">{gt`Checked ${{ checked }}`}</p>
              ) : null}
            </section>
          );
        })}
      </div>
      <Link
        to="/usage"
        onClick={close}
        className="flex items-center justify-between border-t pt-2.5 text-sm hover:text-info-foreground"
      >
        <T>Open token tracker</T>
        <ChevronRightIcon className="size-3.5" />
      </Link>
    </>
  );
}

function RemainingRing({ left }: { left: number | null }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      className={cn(
        "size-5 shrink-0 @max-[18rem]/usage:size-4 @max-[14.5rem]/usage:size-3.5",
        left === null
          ? "text-secondary-label"
          : left <= 10
            ? "text-warning-foreground"
            : "text-sidebar-foreground/80",
      )}
    >
      <circle cx="10" cy="10" r="8" className="opacity-20" />
      {left === null ? (
        <path d="M 6 14 L 14 6" strokeWidth="1.5" />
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

function LimitButton({ summary }: { summary: Summary }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { minimum, partial } = summary;
  const bucket = summary.bucket === "Other" ? gt`Other` : summary.bucket;
  const left = formatRemaining(minimum);
  const name =
    minimum === null ? gt`${{ bucket }}, no current reading` : gt`${{ bucket }}, ${{ left }} left`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={name}
        render={
          <button
            type="button"
            className="min-w-0 flex items-center justify-center rounded-md px-0.5 py-1.5 @max-[14.5rem]/usage:px-0 @max-[14.5rem]/usage:py-1 text-2xs hover:bg-sidebar-row-hover aria-expanded:bg-sidebar-row-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          />
        }
      >
        <span className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-1.5 text-left leading-3.5 @max-[18rem]/usage:gap-x-1 @max-[16rem]/usage:justify-items-center @max-[14.5rem]/usage:flex @max-[14.5rem]/usage:flex-col">
          <span className="row-span-2 @max-[16rem]/usage:row-span-1 @max-[16rem]/usage:row-start-2">
            <RemainingRing left={minimum} />
          </span>
          <span className="max-w-full truncate text-secondary-label @max-[16rem]/usage:col-span-2">
            {bucket}
          </span>
          <span
            className={cn(
              "text-xs font-medium leading-3.5 tabular-nums",
              minimum === null
                ? "text-secondary-label"
                : minimum <= 10
                  ? "text-warning-foreground"
                  : "text-sidebar-foreground",
            )}
          >
            {left}
            {partial ? "*" : null}
          </span>
        </span>
      </PopoverTrigger>
      <PopoverPopup side="top" align="start" padding="compact" className="w-[min(24rem,90vw)]">
        {open ? <LimitDetails summary={summary} close={() => setOpen(false)} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

function Limits() {
  const gt = useGT();
  const entries = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const offline = new Set(
    [...entries].filter(([, entry]) => entry.connection.phase !== "connected").map(([id]) => id),
  );
  const readings = allowanceReadings(entries, offline);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return (
    <div
      role="group"
      aria-label={gt`Remaining plan limits`}
      className="@container/usage -mb-2 grid grid-cols-4 gap-0.5 border-t border-sidebar-border/70 px-1 pt-0.5 [-webkit-app-region:no-drag]"
    >
      {allowanceSummary(readings, now).map((summary) => (
        <LimitButton key={summary.bucket} summary={summary} />
      ))}
    </div>
  );
}

export function AllowanceStrip() {
  const { isMobile } = useSidebarMobile();
  return isMobile ? null : <Limits />;
}
