"""Turns Supercell FlatBuffer glTF files (glb with a FLA2 chunk) into plain glb.

Usage: python3 -I decode_sc_gltf.py <converter dir> <out dir> <in file>...

The converter is Daniil-SV/Supercell-Flat-Converter, checked out at the commit
in src/models/decoder.ts. It is a separate program: this script only imports
its library from <converter dir>, fixes what it does not read in this game's
files (see the two patches below), and writes one plain glb per input file
into <out dir>. One line of JSON per file goes to stdout:
{"file", "ok", "error"?, "warnings"?}. Everything the converter prints while
it reads a file (for example "Unknown format ... Skip...") is returned in
"warnings", so a part it leaves out is never silent.
"""

import contextlib
import io
import json
import os
import sys

# a_uv0 and a_uv1 (Odin attribute indices 2 and 3) in vertex format 22: two
# unsigned 16 bit numbers per vertex, 0 to 65535 for texture coordinates 0 to
# 1. The converter knows only the float form (format 29) and skips these.
PACKED_UV_FORMAT = 22
PACKED_UV_BYTES = 4
UV_NAMES = {2: "TEXCOORD_0", 3: "TEXCOORD_1"}
UNSIGNED_SHORT = 5123
MAX_VERTICES = 1 << 24
MAX_WARNINGS = 64
MAX_WARNING_LENGTH = 300


def packed_uvs(data, offset, stride, attribute_offset, count):
    """The 4 byte texture coordinates of `count` vertices, packed back to back.

    Fails (ValueError) on any value outside the vertex buffer, so a damaged
    descriptor never reads past it."""
    values = (offset, stride, attribute_offset, count)
    if not all(isinstance(v, int) and v >= 0 for v in values):
        raise ValueError(f"bad packed uv descriptor {values}")
    if count > MAX_VERTICES or stride < PACKED_UV_BYTES or attribute_offset + PACKED_UV_BYTES > stride:
        raise ValueError(f"bad packed uv descriptor {values}")
    if count and offset + stride * (count - 1) + attribute_offset + PACKED_UV_BYTES > len(data):
        raise ValueError(f"packed uvs run past the vertex buffer ({len(data)} bytes)")
    view = memoryview(data)
    out = bytearray(count * PACKED_UV_BYTES)
    for vertex in range(count):
        at = offset + stride * vertex + attribute_offset
        out[vertex * PACKED_UV_BYTES:(vertex + 1) * PACKED_UV_BYTES] = view[at:at + PACKED_UV_BYTES]
    return bytes(out)


def is_packed_uv(attribute):
    return attribute.get("format") == PACKED_UV_FORMAT and attribute.get("index") in UV_NAMES


def read_packed_uvs(odin_class, buffer_view_class):
    """Wraps the converter's vertex descriptor reader: it reads every attribute
    it knows, then this adds the packed texture coordinates it would skip."""
    original = odin_class.process_odin_primitive_descriptor

    def process(self, descriptor, attributes, positions_count):
        packed = [a for a in descriptor["attributes"] if is_packed_uv(a)]
        if not packed:
            return original(self, descriptor, attributes, positions_count)
        rest = dict(descriptor)
        rest["attributes"] = [a for a in descriptor["attributes"] if not is_packed_uv(a)]
        original(self, rest, attributes, positions_count)
        data = self.buffers[self.odin_buffer_index].data
        count = int(positions_count)
        for attribute in packed:
            view = buffer_view_class()
            view.data = packed_uvs(
                data, int(descriptor["offset"]), int(descriptor["stride"]), int(attribute["offset"]), count
            )
            self.buffers.append(view)
            attributes[UV_NAMES[attribute["index"]]] = len(self.json["accessors"])
            self.json["accessors"].append({
                "bufferView": len(self.buffers) - 1,
                "componentType": UNSIGNED_SHORT,
                "count": count,
                "normalized": True,
                "type": "VEC2",
            })

    odin_class.process_odin_primitive_descriptor = process


def default_frames(reader_class):
    """A node without frameCount in this game's packed clips has the clip's
    frame count; the converter reads the missing field as None."""
    original = reader_class.read

    def read(self):
        for node in self.nodes:
            if node.get("frameCount") is None:
                node["frameCount"] = self.keyframe_count
        return original(self)

    reader_class.read = read


def printed_lines(text):
    lines = [line.strip()[:MAX_WARNING_LENGTH] for line in text.splitlines() if line.strip()]
    if len(lines) > MAX_WARNINGS:
        lines = lines[:MAX_WARNINGS] + [f"... {len(lines) - MAX_WARNINGS} more lines"]
    return lines


def main() -> int:
    if len(sys.argv) < 4:
        print(__doc__, file=sys.stderr)
        return 2
    converter, out_dir = sys.argv[1], sys.argv[2]
    sys.path.insert(0, os.path.abspath(converter))

    from lib.animation.packedReader import OdinPackedReader  # noqa: E402
    from lib.glTF import glTF  # noqa: E402
    from lib.odin import BufferView, SupercellOdinGLTF  # noqa: E402

    default_frames(OdinPackedReader)
    read_packed_uvs(SupercellOdinGLTF, BufferView)

    os.makedirs(out_dir, exist_ok=True)
    for path in sys.argv[3:]:
        name = os.path.basename(path)
        printed = io.StringIO()
        result = {"file": name, "ok": True}
        try:
            with contextlib.redirect_stdout(printed):
                gltf = glTF()
                with open(path, "rb") as file:
                    gltf.read(file.read())
                for chunk in gltf.chunks:
                    chunk.deserialize_json()
                gltf = SupercellOdinGLTF(gltf).process()
                with open(os.path.join(out_dir, name), "wb") as file:
                    file.write(gltf.write())
        except Exception as error:  # one broken file must not stop the batch
            result = {"error": f"{type(error).__name__}: {error}", "file": name, "ok": False}
        warnings = printed_lines(printed.getvalue())
        if warnings:
            result["warnings"] = warnings
        print(json.dumps(result), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
