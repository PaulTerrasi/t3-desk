import { Link } from "@tanstack/react-router";
import { Maximize2Icon } from "lucide-react";
import { LimitOverview } from "./AllowanceStrip";
import { useDeskCatalog, deskHomeEnabled } from "./deskSuggestions";
import { ArrowLeftIcon, RotateCwIcon, Settings2Icon } from "lucide-react";
import { T, useGT } from "gt-react";
import { usePreviousUtilityPage } from "../sidebar/mainAppLocation";
import { useState } from "react";
import { isElectron } from "~/env";
import { SidebarInset } from "../ui/sidebar";
import { Button } from "../ui/button";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useWorkstreams, useLimitProfile, localPageUrl, localPageSandbox } from "./preferences";

export function LocalPage({
  page,
  subpage = "",
  limits = false,
  full = false,
}: {
  page: "home" | "tracker";
  subpage?: string;
  limits?: boolean;
  full?: boolean;
}) {
  const gt = useGT();
  const back = usePreviousUtilityPage();
  const [config, save] = useWorkstreams();
  const [profile, chooseProfile] = useLimitProfile();
  const [choice, choose] = useState(profile);
  const changed = page === "tracker" && choice !== profile;
  const catalog = useDeskCatalog();
  const child = page === "home" && catalog.pages.find((p) => p.path === subpage);
  const root = localPageUrl(config[page]);
  const url = child && root ? new URL("/" + child.path, root).href : root;
  const [overview, setOverview] = useState(limits);
  const compact = page === "tracker" && !full && deskHomeEnabled();
  const showLimits = compact && (overview || !url);
  const title =
    page === "home"
      ? child
        ? child.title
        : deskHomeEnabled()
          ? gt`My pages`
          : gt`Home`
      : showLimits
        ? gt`Usage`
        : gt`Token tracker`;
  const [editing, setEditing] = useState(false);
  const [version, refresh] = useState(0);
  const [input, setInput] = useState(config[page]);
  const next = localPageUrl(input);
  const controls = (
    <>
      <h1 className="flex-1 text-sm font-medium">{title}</h1>
      <div className="flex items-center gap-2 [-webkit-app-region:no-drag]">
        {compact && url && !editing && (
          <>
            <Button size="sm" variant="ghost-muted" onClick={() => setOverview(!overview)}>
              {overview ? gt`Token tracker` : gt`Limits`}
            </Button>
            <Link
              className="rounded-md p-1.5 text-secondary-label hover:bg-accent"
              to="/home"
              search={{ page: "tracker" }}
              aria-label={gt`Open tracker in main pane`}
              title={gt`Open tracker in main pane`}
            >
              <Maximize2Icon className="size-4" />
            </Link>
          </>
        )}
        {url && !showLimits ? (
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Reload page`}
            onClick={() => refresh((v) => v + 1)}
          >
            <RotateCwIcon />
          </Button>
        ) : null}
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Local page settings`}
          onClick={() => {
            choose(profile);
            setInput(config[page]);
            setEditing(!editing);
          }}
        >
          <Settings2Icon />
        </Button>
      </div>
    </>
  );
  const body =
    showLimits && !editing ? (
      <LimitOverview />
    ) : editing || !url ? (
      <div className="flex min-h-0 flex-1 justify-center scrollbar-gutter-both overflow-y-auto p-6">
        <form
          className="my-auto w-full max-w-md space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim() && !next) return;
            if (changed) chooseProfile(choice);
            save((prev) => ({ ...prev, [page]: next ?? "" }));
            if (next) setOverview(false);
            setEditing(false);
          }}
        >
          <h2 className="text-xl font-medium">{title}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            <T>
              Choose a page served on this Mac. It opens here, inside T3. Leave the address empty to
              remove it.
            </T>
          </p>
          <label className="grid gap-2 text-sm">
            <T>Local URL</T>
            <input
              type="url"
              className="w-full rounded-md border bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-inset focus:ring-ring"
              value={input}
              placeholder="http://127.0.0.1:8080/"
              onChange={(e) => setInput(e.currentTarget.value)}
            />
          </label>
          {page === "tracker" ? (
            <label className="grid gap-2 text-sm">
              <T>Usage indicators on this Mac</T>
              <select
                className="w-full rounded-md border bg-card px-3 py-2 text-sm text-foreground"
                value={choice}
                onChange={(e) => choose(e.currentTarget.value === "cursor" ? "cursor" : "personal")}
              >
                <option value="personal">
                  <T>Claude, Codex, Google</T>
                </option>
                <option value="cursor">
                  <T>Claude, Codex, Grok, Other (Cursor)</T>
                </option>
              </select>
            </label>
          ) : null}
          {input.trim() && !next ? (
            <p role="alert" className="text-sm text-error-foreground">
              <T>
                Use HTTP or HTTPS on localhost or loopback, without credentials, query or fragment.
              </T>
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            {url ? (
              <Button type="button" variant="ghost-muted" onClick={() => setEditing(false)}>
                <T>Cancel</T>
              </Button>
            ) : null}
            <Button type="submit" disabled={!next && (!!input.trim() || (!url && !changed))}>
              {next ? gt`Save and open` : url ? gt`Remove address` : gt`Save`}
            </Button>
          </div>
        </form>
      </div>
    ) : (
      <iframe
        key={`${url}:${version}`}
        title={title}
        src={url}
        style={page === "tracker" ? { colorScheme: "inherit", backgroundColor: "var(--background)" } : undefined}
        referrerPolicy="no-referrer"
        sandbox={localPageSandbox(url, window.location.origin)}
        className="block min-h-0 w-full flex-1 border-0"
      />
    );
  if (page === "tracker" && !full)
    return (
      <AppRouteModal label={title}>
        <header className="flex min-h-12 shrink-0 items-center gap-1 border-b ps-5 pe-2">
          {controls}
          <AppRouteModalClose />
        </header>
        {body}
      </AppRouteModal>
    );
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Previous page`}
          className="[-webkit-app-region:no-drag]"
          onClick={back}
        >
          <ArrowLeftIcon />
        </Button>
        {controls}
      </WorkspacePageHeader>
      {body}
    </SidebarInset>
  );
}
