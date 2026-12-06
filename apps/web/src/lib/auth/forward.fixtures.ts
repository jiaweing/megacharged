/* Shared by the forwarding tests. Example hosts, not real deployments. */
export const WEB = "https://web.example";
export const API = "http://api.internal:3000";
export const CLIENT_IP_HEADER = "x-test-client-ip";

export const SESSION_COOKIE =
	"__Secure-better-auth.session_token=abc.def; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax";
export const OTHER_COOKIE =
	"__Secure-better-auth.dont_remember=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax";
