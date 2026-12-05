import { chunkReloadScript } from "@/lib/chunk-reload";

/**
 * Inline script for the document head: reloads the page once when a script
 * chunk fails to load (see lib/chunk-reload.ts). It is plain HTML, not a
 * bundled chunk, so it also runs when the page's own chunks are the ones that
 * fail.
 */
export default function ChunkReload() {
	return (
		<script
			// biome-ignore lint/security/noDangerouslySetInnerHtml: the text is our own function source and two constants, no user input
			dangerouslySetInnerHTML={{ __html: chunkReloadScript() }}
			id="chunk-reload"
		/>
	);
}
