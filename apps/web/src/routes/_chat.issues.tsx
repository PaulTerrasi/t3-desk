import { createFileRoute, redirect } from "@tanstack/react-router";

import { ticketSearch } from "../components/board/BoardFilter";
import { issuesSearchFromUrl } from "../components/issue/issuesSearch.logic";

export const Route = createFileRoute("/_chat/issues")({
  validateSearch: issuesSearchFromUrl,
  beforeLoad: ({search}) => { throw redirect({to:"/pull-requests", search:ticketSearch(issuesSearchFromUrl(search)), replace:true}); },
});
