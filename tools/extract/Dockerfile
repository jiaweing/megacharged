# syntax=docker/dockerfile:1.7
#
# The updater image of the automatic update job (tools/extract/update.ts):
# Bun, the workspace code the job needs and astcenc for the art step. Build
# it from the repository root:
#   docker build -f tools/extract/Dockerfile -t mocodb-updater .
# Nothing secret is baked in: DATABASE_URL and the folders come at run time
# (see "Automatic updates" in tools/extract/README.md).

# Bun 1.4.4 (packageManager in package.json), pinned by its image index digest.
ARG BUN_IMAGE=oven/bun:1.4.4@sha256:1d22548f177f4ff38e0c15baa3c2c46c6c2060ba2d1bc573bb4720b407548f1d

FROM ${BUN_IMAGE} AS astcenc
# astcenc 5.7.1 Linux x64 from the official ARM-software release, pinned by
# SHA-256; unzip is only in this throwaway stage.
ADD --checksum=sha256:f1d576f0801e7701548da78d782f4bf70dfde3673a238d1a2ac0ebd3511b2f37 \
	https://github.com/ARM-software/astc-encoder/releases/download/5.7.1/astcenc-5.7.1-linux-x64.zip \
	/tmp/astcenc.zip
RUN apt-get update \
	&& apt-get install -y --no-install-recommends unzip \
	&& unzip -j /tmp/astcenc.zip bin/astcenc-sse4.1 -d /opt/astcenc \
	&& mv /opt/astcenc/astcenc-sse4.1 /opt/astcenc/astcenc \
	&& chmod 0755 /opt/astcenc/astcenc

FROM ${BUN_IMAGE}
WORKDIR /app
# The whole workspace, so the frozen install sees the lockfile as it is;
# Dockerfile.dockerignore keeps node_modules, .git and env files out.
COPY . .
RUN bun install --frozen-lockfile --production --ignore-scripts --filter ./tools/extract
COPY --from=astcenc /opt/astcenc/astcenc /usr/local/bin/astcenc

RUN groupadd --gid 10001 mocodb \
	&& useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin mocodb \
	&& mkdir -p /work /inbox /data/art \
	&& chown 10001:10001 /work /inbox /data/art
USER 10001:10001

ENV ASTCENC=/usr/local/bin/astcenc \
	ART_DIR=/data/art \
	MOCODB_UPDATE_INBOX=/inbox \
	MOCODB_UPDATE_WORK_DIR=/work

ENTRYPOINT ["bun", "tools/extract/update.ts"]
CMD ["check"]
