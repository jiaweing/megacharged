import { closeSync, mkdirSync, openSync, rmSync, writeSync } from "node:fs";
import { dirname } from "node:path";

import { UpdateFailure } from "./outcome";

/**
 * Writes a stream (the tarball on stdin of `import --stdin` and the forced
 * SSH command) to a file, refusing it once it grows past `maxBytes`.
 */
export async function streamToFile(
	stream: AsyncIterable<Uint8Array>,
	path: string,
	maxBytes: number
): Promise<number> {
	mkdirSync(dirname(path), { recursive: true });
	const fd = openSync(path, "w");
	let written = 0;
	try {
		for await (const chunk of stream) {
			written += chunk.length;
			if (written > maxBytes) {
				throw new UpdateFailure(
					"refused",
					`the tarball on stdin is over ${maxBytes} bytes (MOCODB_UPDATE_MAX_TARBALL_MB); nothing imported`
				);
			}
			writeSync(fd, chunk);
		}
	} catch (error) {
		closeSync(fd);
		rmSync(path, { force: true });
		throw error;
	}
	closeSync(fd);
	if (written === 0) {
		rmSync(path, { force: true });
		throw new UpdateFailure("refused", "no tarball on stdin; nothing imported");
	}
	return written;
}
