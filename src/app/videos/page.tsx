import { permanentRedirect } from "next/navigation";
import { listeningHubHref } from "@/lib/public-navigation";

export default function VideosIndexPage() {
  permanentRedirect(listeningHubHref("video"));
}
