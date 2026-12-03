import { getRouteApi } from "@tanstack/react-router";
import ReadingPage from "./Reading";

const route = getRouteApi("/reading/$id");

export default function ReadingRoute() {
  const { id } = route.useParams();
  return <ReadingPage key={id} id={id} />;
}
