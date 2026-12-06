import { polarClient } from "@polar-sh/better-auth/client";
import { createAuthClient } from "better-auth/client";
import { headers } from "next/headers";

import { SESSION_HEADERS, upstreamHeaders } from "./forward";
import { authUpstream, clientIpHeader } from "./upstream";

/**
 * Auth for server components. They ask the auth API directly, with the cookie
 * of the page request: the browser holds that cookie for the web origin, so it
 * arrives here with every page.
 */

const createServerAuth = () =>
	createAuthClient({ baseURL: authUpstream(), plugins: [polarClient()] });

let serverAuth: ReturnType<typeof createServerAuth> | undefined;

const auth = () => {
	serverAuth ??= createServerAuth();
	return serverAuth;
};

const requestHeaders = async (): Promise<Headers> =>
	upstreamHeaders(await headers(), SESSION_HEADERS, clientIpHeader());

/** The signed-in visitor of this page request, or null. Throws when the auth API fails. */
export const getServerSession = async () =>
	auth().getSession({
		fetchOptions: { headers: await requestHeaders(), throw: true },
	});

/** The visitor's Polar customer state, or null when it cannot be read. */
export const getCustomerState = async () => {
	const { data } = await auth().customer.state({
		fetchOptions: { headers: await requestHeaders() },
	});
	return data;
};
