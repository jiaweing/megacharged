import { polarClient } from "@polar-sh/better-auth/client";
import { createAuthClient } from "better-auth/react";

import { ENV } from "@/env";

export const authClient = createAuthClient({
	baseURL: ENV.NEXT_PUBLIC_SERVER_URL,
	plugins: [polarClient()],
});
