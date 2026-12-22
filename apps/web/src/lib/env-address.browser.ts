import type { envAddress as onServer } from "./env-address";

/** A browser has no environment: it reads the address from the page (apiBase in ./asset). */
export const envAddress: typeof onServer = () => undefined;
