"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { CosmeticData, CosmeticSource } from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";

import { dataOf, refId, toLinks } from "@/lib/map/entry-links";

import { Fact, type RecordActions, RecordLink, Section } from "./record-bits";

/**
 * What an outfit, ride, emote or player title is, and how a player gets a
 * cosmetic (one of those, or a weapon skin): the Weapon Sprint reward it is,
 * with the price of the sprint's Premium Style Pass for a premium reward, the story quest that
 * gives it, or a starter outfit. Only what the game files say; a cosmetic
 * the files give no source for (the shop's stock comes from the game's
 * server) shows no section.
 */

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
] as const;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-11-01" to "1 Nov 2026". */
export function showDay(day: string): string | undefined {
	const match = DAY.exec(day);
	const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
	return match && month
		? `${Number(match[3])} ${month} ${match[1]}`
		: undefined;
}

/** 899 to "US$8.99". */
export const showUsPrice = (cents: number): string =>
	`US$${(cents / 100).toFixed(2)}`;

/** The dates of a sprint, "1 Nov 2026 to 31 Dec 2027", or one end of them. */
export function sprintDates(
	starts?: string,
	ends?: string
): string | undefined {
	const from = starts ? showDay(starts) : undefined;
	const to = ends ? showDay(ends) : undefined;
	if (from && to) {
		return `${from} to ${to}`;
	}
	if (from) {
		return `From ${from}`;
	}
	return to ? `Until ${to}` : undefined;
}

type SprintSource = Extract<CosmeticSource, { type: "sprint" }>;

function SprintFacts({ source }: { source: SprintSource }) {
	const premium = source.track === "premium";
	const dates = sprintDates(source.starts, source.ends);
	return (
		<dl className="overflow-hidden rounded-xl">
			<Fact label="Event" value={source.name} />
			<Fact
				label="Reward"
				value={`#${source.reward}, ${premium ? "Premium Style Pass" : "free"}`}
			/>
			{premium && source.passUsCents !== undefined ? (
				<Fact
					label="Premium Style Pass"
					value={showUsPrice(source.passUsCents)}
				/>
			) : null}
			{dates ? <Fact label="Dates" value={dates} /> : null}
		</dl>
	);
}

const NOTE = "px-1 font-label text-muted-foreground text-sm";

/** Every way the game files give a cosmetic, or nothing when they give none. */
export function HowToGet({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const { sources = [] } = dataOf<CosmeticData>(entity);
	if (sources.length === 0) {
		return null;
	}
	const links = toLinks(entity);
	return (
		<Section title="How to get">
			{sources.map((source) => {
				const id = JSON.stringify(source);
				if (source.type === "sprint") {
					return <SprintFacts key={id} source={source} />;
				}
				if (source.type === "starter") {
					return (
						<p className={NOTE} key={id}>
							One of the game's starter outfits.
						</p>
					);
				}
				const quest = source.quest ? links[refId(source.quest)] : undefined;
				return quest ? (
					<RecordLink
						key={id}
						link={quest}
						onOpen={actions.onOpen}
						tag="Story quest reward"
					/>
				) : (
					<p className={NOTE} key={id}>
						A story quest reward.
					</p>
				);
			})}
		</Section>
	);
}

/** What kind of emote it is, the title in its colour, the rarity and the set. */
export function CosmeticFacts({ entity }: { entity: EntityDetail }) {
	const data = dataOf<CosmeticData>(entity);
	if (!(data.rarity || data.collection)) {
		return null;
	}
	return (
		<Section title={`About this ${KIND_INFO[entity.kind].label.toLowerCase()}`}>
			<dl className="overflow-hidden rounded-xl">
				{data.emoteType ? <Fact label="Type" value={data.emoteType} /> : null}
				{data.color ? (
					<Fact
						label="In the game"
						value={
							<span
								className="rounded-md bg-moco-night px-2 py-0.5"
								style={{ color: data.color }}
							>
								{entity.name}
							</span>
						}
					/>
				) : null}
				{data.rarity ? <Fact label="Rarity" value={data.rarity} /> : null}
				{data.collection ? (
					<Fact label="Collection" value={data.collection} />
				) : null}
			</dl>
		</Section>
	);
}
