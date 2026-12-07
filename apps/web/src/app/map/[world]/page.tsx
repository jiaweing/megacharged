import { notFound, permanentRedirect } from "next/navigation";

import { getEntity } from "@/lib/game-api";
import { entityHref } from "@/lib/kind-style";

type Params = Promise<{ world: string }>;

/**
 * A world used to have a page of its own here. Its areas, rifts and dojos are
 * in the world's record beside the map now, so old links land there.
 */
export default async function WorldMapPage({
	params,
}: {
	params: Params;
}): Promise<never> {
	const { world: slug } = await params;
	const world = await getEntity("world", slug);
	// Null: the API answered and knows no such world.
	if (world === null) {
		notFound();
	}
	permanentRedirect(entityHref("world", world?.slug ?? slug));
}
