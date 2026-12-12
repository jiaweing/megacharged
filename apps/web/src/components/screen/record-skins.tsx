"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	EntityRef,
	GearData,
	ResolvedRef,
	WeaponSkinData,
} from "@mocodb/game-data/entity";

import { RecordStill } from "@/components/records/record-still";
import { KIND_STYLE } from "@/lib/kind-style";
import { dataOf, refId, toLinks } from "@/lib/map/entry-links";
import { skinNameParts } from "@/lib/skin-name";

import { Fact, type RecordActions, RecordLink, Section } from "./record-bits";

/**
 * The skins of a weapon and the facts of a skin: a weapon shows its skins
 * and their golden variants as a grid of stills, a skin names its weapon,
 * its rarity, its collection and its golden variant (or the skin a golden
 * variant belongs to).
 */

const TILE_SIZES = "(min-width: 768px) 8rem, 30vw";

/** The released records behind refs, with their stills, in name order. */
const resolved = (entity: EntityDetail, refs: readonly EntityRef[] = []) => {
	const { linked = {} } = entity as Partial<EntityDetail>;
	return refs
		.map((ref) => linked[refId(ref)])
		.filter((ref): ref is ResolvedRef => Boolean(ref))
		.sort((a, b) => a.name.localeCompare(b.name));
};

function SkinGrid({
	actions,
	skins,
	title,
}: {
	actions: RecordActions;
	skins: ResolvedRef[];
	title: string;
}) {
	if (skins.length === 0) {
		return null;
	}
	return (
		<Section title={`${title} (${skins.length})`}>
			<ul className="grid grid-cols-3 gap-2">
				{skins.map((skin) => {
					const Icon = KIND_STYLE[skin.kind].icon;
					// The section names the weapon and says golden: the tile leads
					// with the finish, and names the line above it when it has one.
					const parts = skinNameParts(skin.name);
					return (
						<li key={skin.slug}>
							<button
								className="flex w-full flex-col items-center gap-1.5 rounded-xl bg-muted p-2 text-center text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
								onClick={() =>
									actions.onOpen({
										kind: skin.kind,
										name: skin.name,
										slug: skin.slug,
									})
								}
								type="button"
							>
								<span className="relative aspect-square w-full">
									{skin.still ? (
										<RecordStill sizes={TILE_SIZES} still={skin.still} />
									) : (
										<Icon
											aria-hidden="true"
											className="absolute inset-0 m-auto size-8 stroke-[2.5] text-heading-accent"
										/>
									)}
								</span>
								<span className="flex w-full flex-col">
									{parts.finish ? (
										<span className="line-clamp-1 font-medium text-[0.65rem] text-muted-foreground leading-snug">
											{parts.line}
										</span>
									) : null}
									<span className="line-clamp-2 font-semibold text-xs leading-snug">
										{parts.finish ?? parts.line}
									</span>
								</span>
							</button>
						</li>
					);
				})}
			</ul>
		</Section>
	);
}

/** The skins of a weapon and their golden variants. */
export function WeaponSkins({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const data = dataOf<GearData>(entity);
	return (
		<>
			<SkinGrid
				actions={actions}
				skins={resolved(entity, data.skins)}
				title="Skins"
			/>
			<SkinGrid
				actions={actions}
				skins={resolved(entity, data.goldenSkins)}
				title="Golden variants"
			/>
		</>
	);
}

/** What a skin is for, how rare it is and its golden variant. */
export function SkinFacts({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const data = dataOf<WeaponSkinData>(entity);
	const links = toLinks(entity);
	const weapon = data.weapon ? links[refId(data.weapon)] : undefined;
	const golden = data.goldenVariant
		? links[refId(data.goldenVariant)]
		: undefined;
	const base = data.base ? links[refId(data.base)] : undefined;
	return (
		<Section title="About this skin">
			<dl className="overflow-hidden rounded-xl">
				{weapon || !data.weaponName ? null : (
					<Fact label="Weapon" value={data.weaponName} />
				)}
				{data.rarity ? <Fact label="Rarity" value={data.rarity} /> : null}
				{data.collection ? (
					<Fact label="Collection" value={data.collection} />
				) : null}
				<Fact label="Golden" value={data.golden ? "Yes" : "No"} />
			</dl>
			{weapon ? (
				<RecordLink link={weapon} onOpen={actions.onOpen} tag="Skin for" />
			) : null}
			{golden ? (
				<RecordLink
					link={golden}
					onOpen={actions.onOpen}
					tag="Golden variant"
				/>
			) : null}
			{base ? (
				<RecordLink link={base} onOpen={actions.onOpen} tag="Plain skin" />
			) : null}
		</Section>
	);
}
