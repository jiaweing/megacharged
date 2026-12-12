import { readFile } from "node:fs/promises";
import { join } from "node:path";

/*
 * Fonts of the share cards. Golos Text (SIL Open Font License) is in the repo.
 * mocoSans, the game's font from Supercell's mo.co fan kit, is used under the
 * Fan Content Policy, not under this repo's licence, so the public repo does
 * not carry it: it sits in public/fonts/moco-sans on the live site's build
 * only (see the README there). Without it the cards set every line in Golos
 * Text.
 */

// The server runs from apps/web with the whole repo beside it (next start),
// so the font files are read from the source tree, not traced into the output.
const file = (path: string) =>
	readFile(
		/* turbopackIgnore: true */ join(
			/* turbopackIgnore: true */ process.cwd(),
			path
		)
	);

const MOCO_SANS = "public/fonts/moco-sans";

const isMissing = (error: unknown) =>
	(error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

/** A font file that may be absent: undefined when it is not there. */
const optional = (path: string): Promise<Buffer | undefined> =>
	file(path).catch((error: unknown) => {
		if (isMissing(error)) {
			return;
		}
		throw error;
	});

interface OgFont {
	data: Buffer;
	name: string;
	style: "italic" | "normal";
	weight: 700 | 900;
}

/** Golos Text 900 for the wordmark, plus mocoSans Black Italic and Bold when the files are there. */
export async function ogFonts(): Promise<OgFont[]> {
	const [golos, mocoBlackItalic, mocoBold] = await Promise.all([
		file("assets/og/golos-text-900.woff"),
		optional(`${MOCO_SANS}/mocoSans-BlackItalic.otf`),
		optional(`${MOCO_SANS}/mocoSans-Bold.otf`),
	]);
	const fonts: OgFont[] = [
		{ data: golos, name: "Golos Text", style: "normal", weight: 900 },
	];
	if (mocoBlackItalic && mocoBold) {
		fonts.push(
			{ data: mocoBlackItalic, name: "mocoSans", style: "italic", weight: 900 },
			{ data: mocoBold, name: "mocoSans", style: "normal", weight: 700 }
		);
	}
	return fonts;
}
