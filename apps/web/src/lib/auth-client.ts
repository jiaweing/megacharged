import { polarClient } from "@polar-sh/better-auth/client";
import { createAuthClient } from "better-auth/react";

import { apiBase } from "@/lib/asset";

export const authClient = createAuthClient({
	baseURL: apiBase() || undefined,
	plugins: [polarClient()],
});
