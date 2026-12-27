import { createFileRoute } from "@tanstack/react-router";
import { LocalPage } from "../components/workstreams/LocalPage";

export const Route = createFileRoute("/_chat/usage")({
  component: () => <LocalPage page="tracker" />,
});
