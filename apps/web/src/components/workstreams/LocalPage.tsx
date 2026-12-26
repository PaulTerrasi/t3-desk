import { ArrowLeftIcon, RotateCwIcon, Settings2Icon } from "lucide-react";
import { T, useGT } from "gt-react";
import { usePreviousUtilityPage } from "../sidebar/mainAppLocation";
import { useState } from "react";
import { isElectron } from "~/env";
import { SidebarInset } from "../ui/sidebar";
import { Button } from "../ui/button";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useWorkstreams, useLimitProfile, localPageUrl } from "./preferences";

export function LocalPage({ page }: { page: "home" | "tracker" }) {
  const gt = useGT();
  const back = usePreviousUtilityPage();
  const [config, save] = useWorkstreams();
  const [profile, chooseProfile] = useLimitProfile();
  const [choice, choose] = useState(profile);
  const changed = page === "tracker" && choice !== profile;
  const url = localPageUrl(config[page]);
  const title = page === "home" ? gt`Home` : gt`Token tracker`;
  const [editing, setEditing] = useState(false);
  const [version, refresh] = useState(0);
  const [input, setInput] = useState(config[page]);
  const next = localPageUrl(input);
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
        <h1 className="flex-1 text-sm font-medium">{title}</h1>
        <div className="flex items-center gap-2 [-webkit-app-region:no-drag]">
          {url ? (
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
      </WorkspacePageHeader>
      {editing || !url ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <form
            className="w-full max-w-md space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (input.trim() && !next) return;
              if (changed) chooseProfile(choice);
              save((prev) => ({ ...prev, [page]: next ?? "" }));
              setEditing(false);
            }}
          >
            <h2 className="text-xl font-medium">{title}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <T>
                Choose a page served on this Mac. It opens here, inside T3. Leave the address empty
                to remove it.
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
                  onChange={(e) =>
                    choose(e.currentTarget.value === "cursor" ? "cursor" : "personal")
                  }
                >
                  <option value="personal">
                    <T>Claude, Astra, Antigravity</T>
                  </option>
                  <option value="cursor">
                    <T>Claude, Astra, Grok, Other (Cursor)</T>
                  </option>
                </select>
              </label>
            ) : null}
            {input.trim() && !next ? (
              <p role="alert" className="text-sm text-error-foreground">
                <T>
                  Use HTTP or HTTPS on localhost or loopback, without credentials, query or
                  fragment.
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
          key={version}
          title={title}
          src={url}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
          className="block min-h-0 w-full flex-1 border-0"
        />
      )}
    </SidebarInset>
  );
}
