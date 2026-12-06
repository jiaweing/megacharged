import type { Stage, StageMarker } from "./model";

/**
 * The name a marker is remembered by once the reader marks it found. A story
 * map shows the markers of its areas under a longer id; here both get the
 * same name, so a marker found on one map is found on the other.
 */
export function foundKey(
	stage: Pick<Stage, "param" | "places">,
	marker: Pick<StageMarker, "id" | "p">
): string {
	const place = marker.p === undefined ? undefined : stage.places?.[marker.p];
	if (!place) {
		return `${stage.param}|${marker.id}`;
	}
	const prefix = `${place.code}-`;
	const own = marker.id.startsWith(prefix)
		? marker.id.slice(prefix.length)
		: marker.id;
	return `${place.param}|${own}`;
}

/** Saved found marks as a list of names, dropping anything else. */
export function parseFound(text: string | null | undefined): string[] {
	if (!text) {
		return [];
	}
	try {
		const value: unknown = JSON.parse(text);
		return Array.isArray(value)
			? value.filter((item): item is string => typeof item === "string")
			: [];
	} catch {
		return [];
	}
}

/** How the map draws its pins. One choice for every marker type on every map. */
export interface MapSettings {
	/** Markers close together share a count bubble. */
	grouped: boolean;
	/** Markers the reader marked found get no pin. */
	hideFound: boolean;
	/** Every pin shows its name once the map is zoomed in. */
	names: boolean;
}

export const DEFAULT_SETTINGS: MapSettings = {
	grouped: true,
	hideFound: false,
	names: false,
};

/** Saved settings, with the usual value for anything missing or unreadable. */
export function parseSettings(text: string | null | undefined): MapSettings {
	if (!text) {
		return DEFAULT_SETTINGS;
	}
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== "object" || value === null) {
			return DEFAULT_SETTINGS;
		}
		const saved = value as Record<string, unknown>;
		const pick = (key: keyof MapSettings): boolean =>
			typeof saved[key] === "boolean"
				? (saved[key] as boolean)
				: DEFAULT_SETTINGS[key];
		return {
			grouped: pick("grouped"),
			hideFound: pick("hideFound"),
			names: pick("names"),
		};
	} catch {
		return DEFAULT_SETTINGS;
	}
}
