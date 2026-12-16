import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();

import type { NextConfig } from "next";

import { withPwa } from "./pwa.config";
import { accountRedirects } from "./src/lib/account-routes";
import { exportedCommit } from "./src/lib/commit";
import { kindAliasRedirects, movedPageRedirects } from "./src/lib/kind-aliases";
import { retiredPageRedirects } from "./src/lib/retired-pages";

/**
 * Local runs only (next dev): /live-api/* passes on to the live game API, so a
 * checkout with no API or database of its own can use it from the browser
 * without leaving its own origin (the API allows the site's origin only). The
 * README sets NEXT_PUBLIC_SERVER_URL to http://localhost:3001/live-api for
 * this. A build never has the rewrite.
 */
const LIVE_API = "https://mocodb-api.titan.tf";

const nextConfig: NextConfig = {
	// The commit, so an error report names the source it came from; else a random id.
	generateBuildId: () => exportedCommit,
	reactCompiler: true,
	redirects: async () => [
		...accountRedirects(),
		...retiredPageRedirects(),
		...movedPageRedirects(),
		...kindAliasRedirects(),
	],
	rewrites: async () =>
		process.env.NODE_ENV === "development"
			? [{ destination: `${LIVE_API}/:path*`, source: "/live-api/:path*" }]
			: [],
	transpilePackages: ["shiki"],
	typedRoutes: true,
};

export default withVarlock(withPwa(nextConfig));
