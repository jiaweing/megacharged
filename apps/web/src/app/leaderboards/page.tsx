import { KIND_INFO } from "@mocodb/game-data/kinds";
import { TARGET_KINDS, type TargetList } from "@mocodb/game-data/targets";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";

import { Offline, PageBand } from "@/components/game/bits";
import { SpeedrunLink } from "@/components/game/speedrun-link";
import { TargetBoard } from "@/components/leaderboards/target-board";
import { placesSummary } from "@/lib/game/leaderboards";
import { getTargets } from "@/lib/game-api";

export const metadata: Metadata = {
	description:
		"The score and time goals mo.co's game files set for some rift and dojo runs, with links to the community's runs on speedrun.com.",
	title: "Leaderboards",
};

/** The page when the live version's records carry no score or time goals. */
function NoTargets({ gameVersion }: { gameVersion?: string }) {
	return (
		<div className="flex flex-col gap-5">
			<p className="max-w-2xl rounded-xl bg-muted p-4 font-label font-medium text-foreground text-sm/snug">
				{gameVersion
					? `Megacharged has no score or time goals for game version ${gameVersion}: none of its released rifts and dojos carries one.`
					: "Megacharged has no game version to read score or time goals from."}
			</p>
			{TARGET_KINDS.map((kind) => (
				<div className="flex flex-col gap-1" key={kind}>
					<h2 className="text-xl">{KIND_INFO[kind].plural}</h2>
					<SpeedrunLink kind={kind} />
				</div>
			))}
		</div>
	);
}

/**
 * The hero line: only the places the game files give goals (a few of all
 * rifts and dojos), counted, with the version they come from.
 */
function heroLine(list: TargetList | undefined): string {
	const version = list?.gameVersion ? ` of version ${list.gameVersion}` : "";
	const what =
		"points to reach in a score hunt, and the time a dojo must be cleared in for a weapon's mastery";
	if (list && list.places.length > 0) {
		return `The game files${version} set goals for ${placesSummary(list.places)}: ${what}.`;
	}
	return `The goals the game files${version} hold for the rifts and dojos that have any: ${what}.`;
}

/**
 * /leaderboards: Megacharged's own data, the goals the game files set for the
 * rifts and dojos that have any, and for each kind a link out to the
 * community's runs on speedrun.com (never copied here).
 */
export default async function LeaderboardsPage() {
	const list = await getTargets();
	return (
		<>
			<PageBand>
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="mint">Leaderboards</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						Score and time <span className="text-moco-cyan">goals</span>
					</h1>
					<p className="max-w-2xl font-medium text-lg/relaxed text-white/85">
						{heroLine(list)}
					</p>
				</div>
			</PageBand>
			<section className="mx-auto w-full max-w-6xl px-5 pt-4 pb-20 md:px-8 md:pb-28">
				{list === undefined ? <Offline what="the leaderboards" /> : null}
				{list && list.places.length > 0 ? (
					<TargetBoard places={list.places} />
				) : null}
				{list && list.places.length === 0 ? (
					<NoTargets gameVersion={list.gameVersion} />
				) : null}
			</section>
		</>
	);
}
