import type {
	Animation,
	Document,
	Node,
	Primitive,
	Skin,
} from "@gltf-transform/core";

/**
 * What the ground covers. The game draws a character standing on the
 * ground, and its animators keep a prop the pose does not use under it: the
 * fish of Luna's cat rests half a body below her feet until the eating clip
 * lifts it, the Beastmaster's phone lies far below the floor. The site has
 * no ground, so such a prop would hang in the air under the character.
 *
 * So a mesh that stays wholly below the ground (z 0 in the game's space)
 * for the whole idle clip is left out. The rule goes by mesh, not by name: a
 * mesh that shows any part above the ground at any time of the clip (a root,
 * a pipe, a half sunk barricade) stays whole.
 */

/** Evenly spread times of the clip that are looked at. */
const SAMPLES = 8;

/** Third row of a matrix: what gives the height (z) of a point. */
type Row = [number, number, number, number];
const REST_ROW: Row = [0, 0, 1, 0];

const heightRow = (node: Node): Row => {
	const matrix = node.getWorldMatrix();
	return [matrix[2], matrix[6], matrix[10], matrix[14]];
};

/** Height row of each joint times its inverse bind matrix. */
function jointRows(skin: Skin): Row[] {
	const inverse = skin.getInverseBindMatrices();
	return skin.listJoints().map((joint, index) => {
		const row = heightRow(joint);
		const bind = inverse?.getElement(index, []);
		return bind
			? ([0, 1, 2, 3].map((column) =>
					row.reduce(
						(sum, value, k) => sum + value * (bind[column * 4 + k] ?? 0),
						0
					)
				) as Row)
			: row;
	});
}

const height = (row: Row, [x = 0, y = 0, z = 0]: number[]): number =>
	row[0] * x + row[1] * y + row[2] * z + row[3];

/**
 * Whether any vertex the primitive draws is above the ground. Only indexed
 * vertices count: the game's meshes share one vertex buffer.
 */
function showsAboveGround(
	primitive: Primitive,
	own: Row,
	rows: Row[] | undefined
): boolean {
	const positions = primitive.getAttribute("POSITION");
	const joints = rows && primitive.getAttribute("JOINTS_0");
	const weights = rows && primitive.getAttribute("WEIGHTS_0");
	if (!positions) {
		return false;
	}
	const drawn = primitive.getIndices()?.getArray() ?? [
		...new Array(positions.getCount()).keys(),
	];
	const point: number[] = [];
	const joint: number[] = [];
	const weight: number[] = [];
	for (const vertex of new Set(drawn)) {
		positions.getElement(vertex, point);
		if (!(rows && joints && weights)) {
			if (height(own, point) > 0) {
				return true;
			}
			continue;
		}
		joints.getElement(vertex, joint);
		weights.getElement(vertex, weight);
		const z = weight.reduce(
			// A few rigs use joints their skin does not list; those rest.
			(sum, share, k) =>
				sum + share * height(rows[joint[k] as number] ?? REST_ROW, point),
			0
		);
		if (z > 0) {
			return true;
		}
	}
	return false;
}

/** Puts the animated nodes where the clip has them at `share` of its length. */
function poseAt(animation: Animation, share: number): void {
	const channels = animation.listChannels();
	const end = Math.max(
		0,
		...channels.map((channel) => {
			const times = channel.getSampler()?.getInput()?.getArray();
			return times?.at(-1) ?? 0;
		})
	);
	for (const channel of channels) {
		const node = channel.getTargetNode();
		const times = channel.getSampler()?.getInput()?.getArray();
		const values = channel.getSampler()?.getOutput();
		if (!(node && times && values)) {
			continue;
		}
		const after = times.findIndex((time) => time > share * end);
		const key = after < 0 ? times.length - 1 : Math.max(0, after - 1);
		const value: number[] = values.getElement(key, []);
		const path = channel.getTargetPath();
		if (path === "translation") {
			node.setTranslation(value as [number, number, number]);
		} else if (path === "rotation") {
			node.setRotation(value as [number, number, number, number]);
		} else if (path === "scale") {
			node.setScale(value as [number, number, number]);
		}
	}
}

/** Remembers the place of every node; the returned call puts them back. */
function keepPlaces(doc: Document): () => void {
	const kept = doc
		.getRoot()
		.listNodes()
		.map((node) => {
			const translation = node.getTranslation();
			const rotation = node.getRotation();
			const scale = node.getScale();
			return () =>
				node.setTranslation(translation).setRotation(rotation).setScale(scale);
		});
	return () => {
		for (const restore of kept) {
			restore();
		}
	};
}

function showsMesh(node: Node): boolean {
	const skin = node.getSkin();
	const rows = skin ? jointRows(skin) : undefined;
	const own = heightRow(node);
	return Boolean(
		node
			.getMesh()
			?.listPrimitives()
			.some((primitive) => showsAboveGround(primitive, own, rows))
	);
}

/**
 * Takes out every mesh that stays below the ground for the whole idle clip
 * and returns their names. Runs on the posed rig while it is still Z up
 * (idle.ts first, makeYUp after). A model that would lose everything keeps
 * everything.
 */
export function dropBuried(doc: Document): string[] {
	const root = doc.getRoot();
	const drawn = root.listNodes().filter((node) => node.getMesh());
	const buried = new Set(drawn);
	const [animation] = root.listAnimations();
	const restore = keepPlaces(doc);
	for (let sample = 0; sample < (animation ? SAMPLES : 1); sample += 1) {
		if (animation) {
			poseAt(animation, sample / SAMPLES);
		}
		for (const node of buried) {
			if (showsMesh(node)) {
				buried.delete(node);
			}
		}
	}
	restore();
	if (buried.size === drawn.length) {
		return [];
	}
	for (const node of buried) {
		node.setMesh(null).setSkin(null);
	}
	return [...buried].map((node) => node.getName());
}
