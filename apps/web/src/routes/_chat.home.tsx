import { createFileRoute } from "@tanstack/react-router";
import { LocalPage } from "../components/workstreams/LocalPage";

export const Route = createFileRoute("/_chat/home")({
  component: () => <LocalPage page="home" />,
});
