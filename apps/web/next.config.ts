import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();

import type { NextConfig } from "next";

import { withPwa } from "./pwa.config";
import { accountRedirects } from "./src/lib/account-routes";

const nextConfig: NextConfig = {
	reactCompiler: true,
	redirects: async () => accountRedirects(),
	transpilePackages: ["shiki"],
	typedRoutes: true,
};

export default withVarlock(withPwa(nextConfig));
