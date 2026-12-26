import { cn } from "~/lib/utils";

// Use one rail for threads, swarms and the shortcuts under collapsed headings.
// Apply opacity once where the vertical and horizontal strokes overlap.
export function ThreadGroupBranch({
  last,
  active,
  compact,
}: {
  last?: boolean | undefined;
  active?: boolean | undefined;
  compact?: boolean | undefined;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute start-3 -top-px bottom-0 w-2 text-sidebar-foreground",
        active ? "opacity-20" : "opacity-12",
      )}
    >
      {last ? null : <span className="absolute inset-y-0 start-0 border-s border-current" />}
      <span
        className={cn(
          "absolute start-0 top-0 w-full rounded-es border-s border-b border-current",
          compact ? "h-[calc(--spacing(3.75)+1px)]" : "h-[calc(--spacing(4.5)+1px)]",
        )}
      />
    </span>
  );
}
