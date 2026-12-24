import { createFileRoute } from "@tanstack/react-router";
import { deskHomeEnabled } from "../components/workstreams/deskSuggestions";
import { LocalPage } from "../components/workstreams/LocalPage";

export const Route = createFileRoute("/_chat/usage")({
  validateSearch: (search): { view?: "limits" } =>
    search.view === "limits" ? { view: "limits" } : {},
  component: UsageRoute,
});

function UsageRoute() {
  const { view } = Route.useSearch();
  return <LocalPage key={view ?? "tracker"} page="tracker" limits={deskHomeEnabled() || view === "limits"} />;
}
