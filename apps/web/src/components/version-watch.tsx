import { buildId } from "@/lib/build-id";

import VersionWatchClient from "./version-watch-client";

/**
 * Hands the build this page was made with to the watch that looks for a new
 * deploy (see lib/version-watch.ts). Renders nothing.
 */
export default function VersionWatch() {
	return <VersionWatchClient build={buildId()} />;
}
