/**
 * Whether a browser says it is a phone, so the server's page holds only the
 * phone's layout instead of both (components/map/use-map-screen.ts). Tablets
 * do not say "Mobile" (an iPad says it is a Mac, or names itself), and a
 * wrong guess mends itself: the browser measures its own window right after.
 */
const PHONE = /Mobi/i;
const TABLET = /iPad|Tablet/i;

export const isPhoneAgent = (agent: string | null | undefined): boolean =>
	Boolean(agent && PHONE.test(agent) && !TABLET.test(agent));
