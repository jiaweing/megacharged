import { isCurrency, LOOT_PROFILES, RESOURCES, spriteRef } from "../art/wanted";
import { CHARACTERS } from "./characters";
import { type ExtractedData, str } from "./load";

/**
 * Icon of the first item with a picture that a character's loot profile
 * drops; currencies such as coins are skipped, every monster drops those.
 */
export function dropIcon(
	data: ExtractedData,
	character: string | undefined
): string | undefined {
	const profile = str(data.table(CHARACTERS).row(character)?.LootProfile);
	for (const row of data.table(LOOT_PROFILES).get(profile)?.rows ?? []) {
		const name = str(row.Resources);
		const resource = data.table(RESOURCES).row(name);
		const icon = spriteRef(resource?.IconAsset);
		const type = str(resource?.Type);
		if (icon && type === "Resource" && !isCurrency(name ?? "", type)) {
			return icon;
		}
	}
}
