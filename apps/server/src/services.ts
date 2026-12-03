import { createAuth } from "@mocodb/auth";
import { createDb } from "@mocodb/db";

import { ENV } from "./env.server";

export const db = await createDb(ENV);
export const auth = createAuth(ENV, db);
