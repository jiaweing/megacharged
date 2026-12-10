import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();

import type { NextConfig } from "next";

import { withPwa } from "./pwa.config";
import { accountRedirects } from "./src/lib/account-routes";
import { retiredPageRedirects } from "./src/lib/retired-pages";

const nextConfig: NextConfig = {
	reactCompiler: true,
	redirects: async () => [...accountRedirects(), ...retiredPageRedirects()],
	transpilePackages: ["shiki"],
	typedRoutes: true,
};

export default withVarlock(withPwa(nextConfig));
