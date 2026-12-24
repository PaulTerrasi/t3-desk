import { collectComposerPromptInlineTokens } from "@t3tools/client-runtime/composer-editor/mentions";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { type DraftId, type DraftSessionState, useComposerDraftStore } from "~/composerDraftStore";
import type { WorkstreamPreferences } from "./preferences";

type Skills = WorkstreamPreferences["skills"];
type Choice = { added: string | undefined; ignored: string[]; linked: boolean };

// Only the live draft can vouch for an insertion. Treat restored text as authored.
const choices = new WeakMap<DraftSessionState, Choice>();

function mentions(prompt: string) {
  if (!prompt.includes("$")) return [];
  // Recognize a complete name at the caret without committing the editor's trailing space.
  return collectComposerPromptInlineTokens(`${prompt}\n`).flatMap((token) =>
    token.type === "skill" && token.source.startsWith("$") ? [token.value] : [],
  );
}

function leading(prompt: string, added: string | undefined, previous?: string) {
  if (!added) return undefined;
  const token = added.trimEnd();
  if (!prompt.startsWith(token) || /\S/.test(prompt.charAt(token.length))) return undefined;
  // Inserting or deleting a duplicate at the front makes ownership ambiguous.
  if (previous?.startsWith(added) && (previous.endsWith(prompt) || prompt.endsWith(previous))) {
    return undefined;
  }
  return prompt.startsWith(added) ? added : token;
}

function select(
  draftId: DraftId,
  session: DraftSessionState,
  group: ThreadGroup | null,
  choice: Choice,
) {
  const store = useComposerDraftStore.getState();
  if (session.group?.id !== group?.id) {
    store.setLogicalProjectDraftThreadId(
      session.logicalProjectKey,
      scopeProjectRef(session.environmentId, session.projectId),
      draftId,
      { group },
    );
  }
  const current = store.getDraftSession(draftId);
  if (current) choices.set(current, choice);
}

export function chooseWorkstream(draftId: DraftId, group: ThreadGroup | null, skills: Skills) {
  const store = useComposerDraftStore.getState();
  const session = store.getDraftSession(draftId);
  if (!session || session.promotedTo) return;
  const prompt = store.getComposerDraft(draftId)?.prompt ?? "";
  const previous = leading(prompt, choices.get(session)?.added);
  const skill = skills.find((s) => s.groupId === group?.id)?.name;
  if (skill && previous?.trimEnd() === `$${skill}` && group?.id === session.group?.id) return;
  const body = prompt.slice(previous?.length ?? 0);
  const names = mentions(body);
  const added = skill && !names.includes(skill) ? `$${skill} ` : undefined;
  select(draftId, session, group, { added, ignored: skill ? [] : names, linked: !!added });
  const next = (added ?? "") + body;
  if (next !== prompt) store.setPrompt(draftId, next);
}

export function watchWorkstream(draftId: DraftId, groups: readonly ThreadGroup[], skills: Skills) {
  function sync(previous?: string) {
    const store = useComposerDraftStore.getState();
    const session = store.getDraftSession(draftId);
    if (!session || session.promotedTo || store.sendingDraftsByThreadKey[draftId]) return;
    const prompt = store.getComposerDraft(draftId)?.prompt ?? "";
    const choice: Choice = choices.get(session) ?? { added: undefined, ignored: [], linked: false };
    choice.added = leading(prompt, choice.added, previous);
    if (!skills.length) return;
    const names = mentions(prompt);
    choice.ignored = choice.ignored.filter((name) => names.includes(name));
    const selected = session.group;
    if (skills.some((s) => s.groupId === selected?.id && names.includes(s.name))) return;
    for (const name of names) {
      if (choice.ignored.includes(name)) continue;
      const group = groups.find((g) => skills.some((s) => s.groupId === g.id && s.name === name));
      if (group) {
        select(draftId, session, group, { ...choice, linked: true });
        return;
      }
    }
    if (choice.linked) select(draftId, session, null, { ...choice, linked: false });
  }

  sync();
  return useComposerDraftStore.subscribe((state, before) => {
    const current = state.draftThreadsByThreadKey[draftId];
    const prior = before.draftThreadsByThreadKey[draftId];
    if (prior && current && prior !== current && prior.group?.id === current.group?.id) {
      const choice = choices.get(prior);
      if (choice) choices.set(current, choice);
    }
    const previous = before.draftsByThreadKey[draftId]?.prompt ?? "";
    if ((state.draftsByThreadKey[draftId]?.prompt ?? "") !== previous) sync(previous);
  });
}
