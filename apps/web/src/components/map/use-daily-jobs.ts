"use client";

import {
	type DailyJobList,
	type DailyJobPlace,
	placeJobs,
} from "@mocodb/game-data/daily-jobs";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { localStore } from "@/lib/local-store";
import {
	checkDay,
	checksOn,
	clearShown,
	cycleCheck,
	DAILY_CHECKS_NAME,
	DAILY_CHECKS_VERSION,
	type DailyChecks,
	type DayChecks,
	dailyCheckId,
	jobMarkers,
	NO_CHECKS,
	parseChecks,
	placesOnStage,
	readDailyJobs,
	resetChecks,
	shownPicks,
} from "@/lib/map/daily-jobs";
import type { Stage, StageMarker } from "@/lib/map/model";
import {
	type ApiResult,
	type ApiStore,
	useApiValue,
} from "@/lib/screen/use-api";

const PATH = "/api/daily-jobs";
const TICK_MS = 30_000;

const answers: ApiStore<DailyJobList> = new Map();

const checksStore = localStore({
	keep: (checks) => checks.done.length > 0 || checks.shown.length > 0,
	name: DAILY_CHECKS_NAME,
	parse: parseChecks,
	version: DAILY_CHECKS_VERSION,
});

/** The time now, ticking every half minute; undefined until the page runs in the browser. */
function useNow(): Date | undefined {
	const [now, setNow] = useState<Date | undefined>(undefined);
	useEffect(() => {
		setNow(new Date());
		const timer = setInterval(() => setNow(new Date()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

export interface DailyJobsState {
	answer: ApiResult<DailyJobList>;
	/** Takes this map's jobs off the map; done marks stay. */
	clearMap: () => void;
	/** Next mark of a job: none, on the map, done, none. */
	cycle: (id: string) => void;
	/**
	 * The pins of this map's jobs that are on the map, or undefined when none
	 * is: then the map shows what the legend says.
	 */
	markers?: StageMarker[];
	/** Today's marks; none until the page runs in the browser. */
	marks: DayChecks;
	now?: Date;
	/** The areas of this map with daily jobs. */
	places: DailyJobPlace[];
	/** Clears every mark of this map's jobs. */
	reset: () => void;
}

/**
 * The daily jobs of the open map and the reader's marks on them, kept in the
 * browser for the game day. The panel's Jobs tab and the map read the same
 * state: a job marked for the map makes its monsters the only pins.
 */
export function useDailyJobs(
	stage: Pick<Stage, "markers" | "param" | "places">
): DailyJobsState {
	const answer = useApiValue(answers, PATH, readDailyJobs);
	const now = useNow();
	const checks = useSyncExternalStore(
		checksStore.subscribe,
		checksStore.read,
		() => NO_CHECKS
	);
	const list = answer.status === "ready" ? answer.value : undefined;
	const day = list && now ? checkDay(now, list) : undefined;
	const places = useMemo(
		() => (list ? placesOnStage(list, stage) : []),
		[list, stage]
	);
	const marks = useMemo(
		() => (day ? checksOn(checks, day) : checksOn(NO_CHECKS, "-")),
		[checks, day]
	);
	const markers = useMemo(() => {
		const picks = shownPicks(places, marks.shown);
		return picks.length > 0 ? jobMarkers(stage, picks) : undefined;
	}, [marks.shown, places, stage]);

	const ids = () =>
		places.flatMap((place) =>
			placeJobs(place).map(({ id }) => dailyCheckId(place.slug, id))
		);
	const write = (change: (day: string) => DailyChecks) => {
		if (day) {
			checksStore.write(change(day));
		}
	};

	return {
		answer,
		clearMap: () => write((at) => clearShown(checksStore.read(), at, ids())),
		cycle: (id) => write((at) => cycleCheck(checksStore.read(), at, id)),
		markers,
		marks,
		now,
		places,
		reset: () => write((at) => resetChecks(checksStore.read(), at, ids())),
	};
}

/**
 * Every area's daily jobs, for a record that names the jobs it is part of.
 * The same answer as the Jobs tab: the API is asked once a page.
 */
export const useDailyJobList = (): ApiResult<DailyJobList> =>
	useApiValue(answers, PATH, readDailyJobs);
