import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";
import type { DraftId } from "~/composerDraftStore";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "~/hooks/useLocalStorage";

const Idea = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  group: Schema.String,
  source: Schema.String,
});
export type Idea = typeof Idea.Type;

const Catalog = Schema.Struct({
  version: Schema.Literal(1),
  personalHost: Schema.optional(Schema.String),
  ideas: Schema.Array(Idea),
  skills: Schema.Array(Schema.Struct({ groupId: Schema.String, name: Schema.String })),
  pages: Schema.Array(
    Schema.Struct({ path: Schema.String, title: Schema.String, pinned: Schema.Boolean }),
  ),
});
export type Catalog = typeof Catalog.Type;
const empty: Catalog = { version: 1, ideas: [], skills: [], pages: [] };
const slug = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/;
const decodeCatalog = Schema.decodeUnknownSync(Catalog);
export function parseCatalog(value: unknown): Catalog {
  const decoded = decodeCatalog(value);
  const ids = new Set<string>();
  const ideas = decoded.ideas.filter((item) => {
    if (
      !slug.test(item.id) ||
      ids.has(item.id) ||
      !item.title.trim() ||
      !item.source.trim() ||
      item.source.length > 8192 ||
      item.title.length > 160 ||
      item.group.length > 80
    )
      return false;
    ids.add(item.id);
    return true;
  });
  return {
    ...decoded,
    ideas,
    pages: decoded.pages.filter(
      (p) => p.title.trim() && /^[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/.test(p.path),
    ),
    skills: decoded.skills.filter((s) => s.groupId && slug.test(s.name)),
  };
}

let catalog = empty;
let serial = 0;
const listeners = new Set<() => void>();
export function deskHomeEnabled() {
  return typeof document !== "undefined" && !!document.head.querySelector('meta[name="desk-home"]');
}
export async function refreshDeskHome() {
  if (!deskHomeEnabled()) return;
  const request = ++serial;
  try {
    const reply = await fetch("/desk-home.json", {
      cache: "no-store",
      credentials: "omit",
      mode: "same-origin",
      redirect: "error",
    });
    if (!reply.ok) return;
    const data = await reply.text();
    if (request !== serial || data.length > 1024 * 1024) return;
    catalog = parseCatalog(JSON.parse(data));
    for (const refresh of listeners) refresh();
  } catch {
    // A missing or half-written local file must not take down the composer.
  }
}
function subscribe(refresh: () => void) {
  listeners.add(refresh);
  if (listeners.size === 1) {
    void refreshDeskHome();
    window.addEventListener("focus", refreshDeskHome);
  }
  return () => {
    listeners.delete(refresh);
    if (!listeners.size) window.removeEventListener("focus", refreshDeskHome);
  };
}
export function useDeskCatalog() {
  return useSyncExternalStore(
    subscribe,
    () => catalog,
    () => empty,
  );
}

const History = Schema.Struct({
  sent: Schema.Array(Schema.String),
  lowered: Schema.Array(Schema.Struct({ id: Schema.String, at: Schema.Number })),
});
type History = typeof History.Type;
const initial: History = { sent: [], lowered: [] };
const historyKey = "t3code:desk:ideas:v1";
const selectedKey = (draft: DraftId) => "t3code:desk:idea-context:v1:" + draft;
const Selection = Schema.Array(Schema.Struct({ idea: Idea, key: Schema.String }));
type Selection = typeof Selection.Type;
const noSelection: Selection = [];

export function rankedIdeas(ideas: readonly Idea[], history: History, now: number) {
  const sent = new Set(history.sent);
  const deferred = new Map(history.lowered.map((item) => [item.id, item.at]));
  return ideas
    .flatMap((idea, index) => {
      if (sent.has(idea.id)) return [];
      const at = deferred.get(idea.id);
      const age = at === undefined ? Infinity : Math.max(0, now - at);
      const penalty = (ideas.length + 1) * Math.pow(0.5, age / (3 * 86400000));
      return [{ idea, rank: index + penalty }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ idea }) => idea);
}

// Keep the two untouched rows where they were when a suggestion moves down.
export function refillIdeas(ordered: readonly Idea[], current: readonly Idea[], omitted?: string) {
  const eligible = ordered.filter((item) => item.id !== omitted);
  const held = current.map((item) => eligible.find((other) => other.id === item.id));
  const next = eligible.filter((item) => !held.includes(item));
  return Array.from({ length: 3 }, (_, index) => held[index] ?? next.shift()).filter(
    (i): i is Idea => !!i,
  );
}

export function useIdeaHistory() {
  return useLocalStorage(historyKey, initial, History);
}
export function useIdeaSelection(draftId: DraftId) {
  return useLocalStorage(selectedKey(draftId), noSelection, Selection);
}

export function captureIdeas(draftId: DraftId | null) {
  const selection =
    draftId && deskHomeEnabled()
      ? readLocalStorageValue(selectedKey(draftId), noSelection, Selection)
      : noSelection;
  return {
    hasContext: selection.length > 0,
    attach(text: string) {
      if (!selection.length) return text;
      const notes = selection.map(({ idea }) => idea.title + "\n" + idea.source);
      return [text, ...notes].filter(Boolean).join("\n\n");
    },
    confirm() {
      if (!draftId || !selection.length) return;
      const sent = new Set(selection.map(({ idea }) => idea.id));
      const keys = new Set(selection.map(({ key }) => key));
      writeLocalStorageValue(
        historyKey,
        (history) => ({
          sent: [...new Set([...history.sent, ...sent])],
          lowered: history.lowered.filter((v) => !sent.has(v.id)),
        }),
        initial,
        History,
        { keepRejected: true },
      );
      writeLocalStorageValue(
        selectedKey(draftId),
        (items) => items.filter(({ key }) => !keys.has(key)),
        noSelection,
        Selection,
        { keepRejected: true },
      );
      void refreshDeskHome();
    },
  };
}
