import { createFileRoute } from "@tanstack/react-router";
import { LocalPage } from "../components/workstreams/LocalPage";

export const Route = createFileRoute("/_chat/home")({
  validateSearch: (search): { page?: string } =>
    typeof search.page === "string" ? { page: search.page } : {},
  component: PagesRoute,
});

function PagesRoute() {
  const { page } = Route.useSearch();
  if (page === "tracker") return <LocalPage page="tracker" full />;
  return <LocalPage page="home" subpage={page ?? ""} />;
}
