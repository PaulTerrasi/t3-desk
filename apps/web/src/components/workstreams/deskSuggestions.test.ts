import { describe, expect, it } from "vite-plus/test";
import { parseCatalog, rankedIdeas, refillIdeas, type Idea } from "./deskSuggestions";

const ideas: Idea[] = ["a", "b", "c", "d", "e"].map((id) => ({
  id,
  title: id,
  group: "Garden",
  source: "Keep the original note.",
}));

describe("local Home suggestions", () => {
  it("fills just the slot pushed down and reintroduces it as the penalty decays", () => {
    const held = refillIdeas(ideas, []);
    const history = { sent: [], lowered: [{ id: "b", at: 5000 }] };
    const lowered = rankedIdeas(ideas, history, 5000);
    expect(refillIdeas(lowered, held, "b").map((i) => i.id)).toEqual(["a", "d", "c"]);
    expect(rankedIdeas(ideas, history, 5000 + 10 * 86400000)).toEqual(ideas);
    expect(rankedIdeas(ideas, history, 5)).toEqual(lowered);
  });
  it("preserves positions across a refresh and only retires sent identities", () => {
    const updated = ideas.map((item) => ({ ...item, title: item.title + " new" }));
    const ranked = rankedIdeas(updated, { sent: ["a", "b"], lowered: [] }, 0);
    expect(refillIdeas(ranked, ideas.slice(0, 3)).map((i) => i.title)).toEqual([
      "d new",
      "e new",
      "c new",
    ]);
    expect(refillIdeas([ideas[2]!], ideas.slice(0, 3))).toEqual([ideas[2]]);
  });
  it("keeps suggestions and page navigation local, unique and bounded", () => {
    const pages = [
      "week/",
      "//outside.invalid",
      "http://outside.invalid/",
      "a/../b",
      "%2fevil",
      "report/2026-01-02/",
      "?redirect",
    ].map((path) => ({ path, title: "Page", pinned: false }));
    const catalog = parseCatalog({
      version: 1,
      ideas: [...ideas, ideas[0], { ...ideas[0], id: "too-large", source: "x".repeat(8193) }],
      pages,
      skills: [],
    });
    expect(catalog.ideas).toEqual(ideas);
    expect(catalog.pages.map((p) => p.path)).toEqual(["week/", "report/2026-01-02/"]);
  });
});
