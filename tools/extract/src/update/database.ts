import mongoose from "mongoose";

const SERVER_SELECTION_TIMEOUT_MS = 15_000;
const SCHEME = /^mongodb(\+srv)?:\/\//;

/**
 * Host and database name of a MongoDB address, for logs and summaries. The
 * address itself (with its credentials) is never printed: everything up to
 * the last "@" is dropped, so a password that holds "@", ":" or "/" without
 * its percent form cannot show up as a host.
 */
export function describeDatabase(url: string): string {
	const address = url.replace(SCHEME, "");
	const rest = address.slice(address.lastIndexOf("@") + 1);
	const [hosts = "", path = ""] = rest.split("/", 2);
	const name = path.split("?")[0] || "test";
	return `${hosts}/${name}`;
}

/** Connects mongoose; errors carry only the host and database name. */
export async function connectDatabase(url: string): Promise<void> {
	try {
		await mongoose.connect(url, {
			serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
		});
	} catch (error) {
		// biome-ignore lint/style/useErrorCause: the driver's error can quote the address with its password, so only its name is kept
		throw new Error(
			`could not reach the database ${describeDatabase(url)}: ${(error as Error).name}`
		);
	}
}

export const disconnectDatabase = (): Promise<void> => mongoose.disconnect();
