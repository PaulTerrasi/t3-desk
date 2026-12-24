import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { expect, it, onTestFinished } from "vite-plus/test";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { chooseWorkstream, watchWorkstream } from "./WorkstreamPicker.logic";

const garden = { id: "a", name: "Garden" };
const kitchen = { id: "b", name: "Kitchen" };
const groups = [garden, kitchen];
const skills = [
  { groupId: garden.id, name: "grow" },
  { groupId: kitchen.id, name: "cook" },
];
const project = scopeProjectRef(EnvironmentId.make("lab"), ProjectId.make("house"));

function draft() {
  const id = DraftId.make("test-picker");
  const store = useComposerDraftStore.getState();
  store.setLogicalProjectDraftThreadId("home", project, id, { branch: "herbs" });
  const stop = watchWorkstream(id, groups, skills);
  onTestFinished(() => {
    stop();
    store.clearDraftThread(id);
  });
  return {
    choose: (group: typeof garden | null) => chooseWorkstream(id, group, skills),
    edit: (text: string) => store.setPrompt(id, text),
    text: () => store.getComposerDraft(id)?.prompt ?? "",
    session: () => store.getDraftSession(id),
  };
}

it("switches only the inserted prefix and keeps edits and draft routing", () => {
  const d = draft();
  const original = d.session();
  d.edit("  sage");
  d.choose(garden);
  expect(d.text()).toBe("$grow   sage");
  d.edit("$grow   sage\n$grow mint");
  d.choose(kitchen);
  expect(d.text()).toBe("$cook   sage\n$grow mint");
  d.choose(null);
  expect(d.text()).toBe("  sage\n$grow mint");
  expect(d.session()).toEqual(original);
});

it("leaves authored tokens alone, even after explicitly clearing or creating a group", () => {
  const d = draft();
  d.edit("$cook $grow");
  expect(d.session()?.group).toEqual(kitchen);
  d.choose(garden);
  d.edit("$cook $grow basil");
  expect(d.session()?.group).toEqual(garden);
  d.choose(null);
  d.edit("$cook $grow basil!");
  expect(d.session()?.group).toBeUndefined();
  const fresh = { id: "c", name: "Pantry" };
  d.choose(fresh);
  expect(d.session()?.group).toEqual(fresh);
  d.choose(null);
  expect(d.text()).toBe("$cook $grow basil!");
  d.edit("$cook basil!");
  d.edit("$cook basil! $grow");
  expect(d.session()?.group).toEqual(garden);
});

it("follows completed skills and undo without rewriting the prompt", () => {
  const d = draft();
  d.edit("$growing /cook");
  expect(d.session()?.group).toBeUndefined();
  d.edit("$growing $cook ");
  expect(d.session()?.group).toEqual(kitchen);
  d.edit("$growing /cook");
  expect(d.session()?.group).toBeUndefined();
  expect(d.text()).toBe("$growing /cook");
});

it("never reclaims a removed prefix when the author retypes it", () => {
  const d = draft();
  d.choose(garden);
  d.edit("");
  d.edit("$grow parsley");
  d.choose(null);
  expect(d.text()).toBe("$grow parsley");
});

it("keeps edited words and ambiguous copies of the picker token", () => {
  const d = draft();
  d.choose(garden);
  d.edit("$grow");
  d.edit("$growing");
  d.choose(null);
  expect(d.text()).toBe("$growing");
  d.choose(garden);
  d.edit("$grow sage $grow $growing");
  d.choose(null);
  expect(d.text()).toBe("$grow sage $grow $growing");
});
