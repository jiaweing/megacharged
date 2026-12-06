"""Turns Supercell FlatBuffer glTF files (glb with a FLA2 chunk) into plain glb.

Usage: python3 -I decode_sc_gltf.py <converter dir> <out dir> <in file>...

The converter is Daniil-SV/Supercell-Flat-Converter, checked out at the commit
in src/models/decoder.ts. It is a separate program: this script only imports
its library from <converter dir>, fixes two defaults it does not set for this
game's files, and writes one plain glb per input file into <out dir>. One
line of JSON per file goes to stdout: {"file", "ok", "error"?}.
"""

import json
import os
import sys


def main() -> int:
    if len(sys.argv) < 4:
        print(__doc__, file=sys.stderr)
        return 2
    converter, out_dir = sys.argv[1], sys.argv[2]
    sys.path.insert(0, os.path.abspath(converter))

    from lib.animation.packedReader import OdinPackedReader  # noqa: E402
    from lib.glTF import glTF  # noqa: E402
    from lib.odin import SupercellOdinGLTF  # noqa: E402

    original_read = OdinPackedReader.read

    def read_with_default_frames(self):
        # A node without frameCount in this game's packed clips has the clip's
        # frame count; the converter reads the missing field as None.
        for node in self.nodes:
            if node.get("frameCount") is None:
                node["frameCount"] = self.keyframe_count
        return original_read(self)

    OdinPackedReader.read = read_with_default_frames

    os.makedirs(out_dir, exist_ok=True)
    failures = 0
    for path in sys.argv[3:]:
        name = os.path.basename(path)
        try:
            gltf = glTF()
            with open(path, "rb") as file:
                gltf.read(file.read())
            for chunk in gltf.chunks:
                chunk.deserialize_json()
            gltf = SupercellOdinGLTF(gltf).process()
            with open(os.path.join(out_dir, name), "wb") as file:
                file.write(gltf.write())
            print(json.dumps({"file": name, "ok": True}), flush=True)
        except Exception as error:  # one broken file must not stop the batch
            failures += 1
            print(
                json.dumps({"error": f"{type(error).__name__}: {error}", "file": name, "ok": False}),
                flush=True,
            )
    return 0


if __name__ == "__main__":
    sys.exit(main())
