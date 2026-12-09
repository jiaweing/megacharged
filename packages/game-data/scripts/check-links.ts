/**
 * Checks the hand-written speedrun.com links (src/speedrun.ts) against
 * speedrun.com's own API, on demand only: `bun run check-links` in
 * packages/game-data, whose package.json has the script. Each category must still exist, belong to mo.co and give the same
 * page address and name. Nothing is saved; the run data itself is never read.
 * Exits 1 when a link is wrong, so it can gate a change to the table.
 */
import { SPEEDRUN_CATEGORIES, SPEEDRUN_GAME } from "../src/speedrun";

const API = "https://www.speedrun.com/api/v1";
const TIMEOUT_MS = 15_000;

interface CategoryBody {
	data?: {
		id?: string;
		links?: { rel?: string; uri?: string }[];
		name?: string;
		weblink?: string;
	};
}

async function checkCategory(
	kind: string,
	category: { id: string; name: string; url: string }
): Promise<string[]> {
	const response = await fetch(`${API}/categories/${category.id}`, {
		headers: { "User-Agent": "mocodb-check-links" },
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (!response.ok) {
		return [`${kind}: category ${category.id} answered ${response.status}`];
	}
	const { data } = (await response.json()) as CategoryBody;
	const problems: string[] = [];
	const game = data?.links?.find((link) => link.rel === "game")?.uri;
	if (!game?.endsWith(`/games/${SPEEDRUN_GAME.id}`)) {
		problems.push(`${kind}: category ${category.id} is not mo.co's (${game})`);
	}
	if (data?.weblink !== category.url) {
		problems.push(
			`${kind}: page is ${data?.weblink}, table has ${category.url}`
		);
	}
	if (data?.name !== category.name) {
		problems.push(`${kind}: name is ${data?.name}, table has ${category.name}`);
	}
	return problems;
}

/* Two categories: asked together, each answer printed in table order. */
const checked = await Promise.all(
	Object.entries(SPEEDRUN_CATEGORIES).flatMap(([kind, category]) =>
		category
			? [
					checkCategory(kind, category).then((found) => ({
						category,
						found,
						kind,
					})),
				]
			: []
	)
);
const problems: string[] = [];
for (const { category, found, kind } of checked) {
	problems.push(...found);
	process.stdout.write(
		`${found.length === 0 ? "ok" : "WRONG"} ${kind} ${category.url}\n`
	);
}
if (problems.length > 0) {
	process.stderr.write(`${problems.join("\n")}\n`);
	process.exit(1);
}
