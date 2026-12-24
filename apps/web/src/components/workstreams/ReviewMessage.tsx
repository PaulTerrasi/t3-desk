import { Link } from "@tanstack/react-router";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { buildThreadRouteParams } from "~/threadRoutes";
import type { Session } from "./reviewSession";

// This is the source message excerpt, never a fabricated turn in the side thread.
export function ReviewMessage({ request }: { request: Session["request"] }) {
  return (
    <article data-review-message="" className="messages-timeline-row-frame">
      <div className="chat-content-lane pt-6 pb-4">
        <div className="mb-3 flex items-center gap-2 text-xs text-secondary-label">
          <Link
            to="/$environmentId/$threadId"
            params={buildThreadRouteParams(request.source)}
            className="font-medium hover:text-foreground hover:underline"
          >
            {request.title}
          </Link>
          <span aria-hidden>·</span>
          <span>{request.code}</span>
        </div>
        <p className="text-base leading-6 font-semibold wrap-anywhere">{request.question}</p>
        {request.note ? (
          <p className="mt-2 text-sm leading-6 text-pretty wrap-anywhere">{request.note}</p>
        ) : null}
        {request.related.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {request.related.map(({ ref, label }) => (
              <Link
                key={scopedThreadKey(ref)}
                to="/$environmentId/$threadId"
                params={buildThreadRouteParams(ref)}
                className="text-xs text-info-foreground hover:underline"
              >
                {label}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
