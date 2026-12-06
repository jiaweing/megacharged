import { polarClient } from "@polar-sh/better-auth/client";
import { createAuthClient } from "better-auth/react";

/**
 * Auth in the browser. No base URL: calls go to /api/auth on the page's own
 * origin, where the web app passes them on to the auth API (see
 * lib/auth/forward.ts). That keeps the session cookie first-party on the web
 * host, so server components receive it with every page request. Server
 * components use lib/auth/server.ts instead.
 */
export const authClient = createAuthClient({
	plugins: [polarClient()],
});
