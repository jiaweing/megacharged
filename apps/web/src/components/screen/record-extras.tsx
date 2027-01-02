"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	EntityRef,
	GearData,
	LandmarkData,
	MutationData,
} from "@mocodb/game-data/entity";

import { dataOf, refId, toLinks } from "@/lib/map/entry-links";
import type { EntryLink } from "@/lib/map/model";

import { number } from "./panel-styles";
import { Fact, type RecordActions, RecordLink, Section } from "./record-bits";

/**
 * What a weapon takes to unlock and its mutations, the facts of a mutation,
 * and the landmarks of an area. Only what the game files say: no map file
 * tells where a landmark stands, so it links to its area.
 */

interface PartProps {
	actions: RecordActions;
	entity: EntityDetail;
}

/** The released records behind refs, in their order. */
const linksOf = (
	entity: EntityDetail,
	refs: readonly EntityRef[] = []
): EntryLink[] => {
	const links = toLinks(entity);
	return refs
		.map((ref) => links[refId(ref)])
		.filter((link): link is EntryLink => Boolean(link));
};

/** A titled list of records; nothing when none is released. */
function LinkList({
	actions,
	links,
	title,
}: {
	actions: RecordActions;
	links: readonly EntryLink[];
	title: string;
}) {
	if (links.length === 0) {
		return null;
	}
	return (
		<Section title={title}>
			<ul className="flex flex-col gap-1">
				{links.map((link) => (
					<li key={link.slug}>
						<RecordLink link={link} onOpen={actions.onOpen} />
					</li>
				))}
			</ul>
		</Section>
	);
}

/** What a weapon takes to unlock: a Weaponsmith level, and Chaos Energy to build it. */
export function WeaponUnlock({ entity }: { entity: EntityDetail }) {
	const { buildCost, unlockLevel } = dataOf<GearData>(entity);
	if (buildCost === undefined && unlockLevel === undefined) {
		return null;
	}
	return (
		<Section title="How to unlock">
			<dl className="overflow-hidden rounded-xl">
				{unlockLevel === undefined ? null : (
					<Fact label="Weaponsmith level" value={number.format(unlockLevel)} />
				)}
				{buildCost === undefined ? null : (
					<Fact
						label="Chaos Energy to build"
						value={number.format(buildCost)}
					/>
				)}
			</dl>
		</Section>
	);
}

/** The mutations of a weapon, by the weapon level they need. */
export function WeaponMutations({ actions, entity }: PartProps) {
	const { mutations } = dataOf<GearData>(entity);
	return (
		<LinkList
			actions={actions}
			links={linksOf(entity, mutations)}
			title="Mutations"
		/>
	);
}

/** What a mutation changes and what it needs. */
export function MutationFacts({ actions, entity }: PartProps) {
	const { chaosEnergy, level, sourceName, weapon, weaponName } =
		dataOf<MutationData>(entity);
	const [link] = linksOf(entity, weapon ? [weapon] : []);
	return (
		<Section title="About this mutation">
			{link ? (
				<RecordLink link={link} onOpen={actions.onOpen} tag="Weapon" />
			) : null}
			<dl className="overflow-hidden rounded-xl">
				{!link && weaponName ? (
					<Fact label="Weapon" value={weaponName} />
				) : null}
				{sourceName ? <Fact label="Changes" value={sourceName} /> : null}
				{level === undefined ? null : (
					<Fact label="Weapon level" value={number.format(level)} />
				)}
				{chaosEnergy === undefined ? null : (
					<Fact label="Chaos Energy" value={number.format(chaosEnergy)} />
				)}
				<Fact label="Core" value="Its own mutation core" />
			</dl>
		</Section>
	);
}

/** The area a landmark belongs to. */
export function LandmarkPlace({ actions, entity }: PartProps) {
	const { area } = dataOf<LandmarkData>(entity);
	return (
		<LinkList
			actions={actions}
			links={linksOf(entity, area ? [area] : [])}
			title="Where it is"
		/>
	);
}

/** The landmarks of an area. */
export function AreaLandmarks({ actions, entity }: PartProps) {
	const { landmarks } = dataOf<AreaData>(entity);
	return (
		<LinkList
			actions={actions}
			links={linksOf(entity, landmarks)}
			title="Landmarks"
		/>
	);
}
