"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { RiftData } from "@mocodb/game-data/entity";
import { LEADERBOARDS_PATH } from "@mocodb/game-data/site";
import { isTargetKind, targetWeapons } from "@mocodb/game-data/targets";
import Link from "next/link";

import { SpeedrunLink } from "@/components/game/speedrun-link";
import { TargetGoals } from "@/components/game/target-goals";
import { dataOf } from "@/lib/map/entry-links";

import { NOTE } from "./panel-styles";
import { Section } from "./record-bits";

/**
 * The "Targets" section of a rift or dojo: the score and time goals the game
 * files set for a run (data.targets), what a dojo's time goals count for, the
 * link to the leaderboards page and the link out to the community's runs on
 * speedrun.com. A record imported before targets were read has none, and
 * then the section is not there at all.
 */
export function RecordTargets({ entity }: { entity: EntityDetail }) {
	if (!isTargetKind(entity.kind)) {
		return null;
	}
	const targets = dataOf<RiftData>(entity).targets ?? [];
	if (targets.length === 0) {
		return null;
	}
	const weapons = targetWeapons(targets);
	return (
		<Section title="Targets">
			<TargetGoals targets={targets} />
			{weapons.length > 0 ? (
				<p className={NOTE}>
					The time goals count for {weapons.join(" and ")} mastery: clear the
					dojo within the time to earn its reward.
				</p>
			) : null}
			<Link
				className="self-start rounded-md font-bold font-label text-heading-accent text-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
				href={LEADERBOARDS_PATH}
			>
				Every rift and dojo with targets
			</Link>
			<SpeedrunLink kind={entity.kind} />
		</Section>
	);
}
