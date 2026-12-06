import { ENV } from "@/env";
import { apiBase } from "@/lib/asset";

import { clientIpHeaderName } from "./client-ip";

const WEB_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * The origin server code reaches the auth API at: the direct address inside
 * the deployment when there is one, the public address otherwise. Only the
 * origin counts, for the forwarding route and for server components alike, so
 * an address with a path cannot send the two to different places. An address
 * that cannot be read, or is not an http or https one, such as api:3000
 * without its scheme, is an error. The message leaves the address out: it may
 * be the internal one.
 */
export const upstreamOrigin = (
	internalAddress: string | undefined,
	publicAddress: string
): string => {
	const address = internalAddress?.trim() || publicAddress;
	const url = URL.canParse(address) ? new URL(address) : undefined;
	if (!(url && WEB_PROTOCOLS.has(url.protocol))) {
		throw new Error("The auth API address is not an http or https address");
	}
	return url.origin;
};

/**
 * Where server code reaches the auth API. API_INTERNAL_URL does not pass the
 * public proxy again, so the visitor's address set here reaches the API as
 * sent.
 */
export const authUpstream = (): string =>
	upstreamOrigin(ENV.API_INTERNAL_URL, apiBase());

/** The header the proxy in front of the web app puts the visitor's address in. */
export const clientIpHeader = (): string | undefined =>
	clientIpHeaderName(ENV.CLIENT_IP_HEADER);
