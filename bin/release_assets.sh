#!/usr/bin/env bash

set -euo pipefail

# Creates the files that are attached to a GitHub release.
#
# Usage: bash bin/release_assets.sh <release tag> <output directory> [<image reference>]
#
#   <release tag>        The name of the release. The file names contain the name.
#   <output directory>   The directory for the files. The script creates the directory.
#                        If the directory contains a file, then the script stops.
#   <image reference>    The app image in the local Docker. If you omit the image
#                        reference, then the script does not create the image file.
#
# Files:
#   media_<release tag>_compose.tar.gz   docker-compose.yml, .env, and the Elasticsearch
#                                        settings that docker-compose.yml mounts
#   config.schema.json                   The JSON Schema of the config file
#   media_app_<image tag>.tar.gz         The app image. Load the file with `docker load`.
#   SHA256SUMS                           The checksums of the files above

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: bash bin/release_assets.sh <release tag> <output directory> [<image reference>]" >&2
  exit 1
fi

RELEASE_TAG="$1"
OUT_DIR="$2"
IMAGE_REF="${3:-}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && cd .. && pwd)"

mkdir -p "${OUT_DIR}"
OUT_DIR="$(cd "${OUT_DIR}" && pwd)"

# SHA256SUMS lists every file in the directory, so a file of another run must not be there.
if [[ -n "$(find "${OUT_DIR}" -mindepth 1 -print -quit)" ]]; then
  echo "The output directory is not empty: ${OUT_DIR}" >&2
  exit 1
fi

# The owner in the archive is root, so that the archive does not contain the name of
# the user who runs the script.
tar -czf "${OUT_DIR}/media_${RELEASE_TAG}_compose.tar.gz" -C "${ROOT_DIR}" \
  --owner=0 --group=0 --numeric-owner \
  docker-compose.yml \
  .env \
  Elasticsearch/elasticsearch.yml \
  Elasticsearch/log4j2.properties

cp "${ROOT_DIR}/app/config.schema.json" "${OUT_DIR}/config.schema.json"

if [[ -n "${IMAGE_REF}" ]]; then
  # The image tag is the part after the last colon.
  docker save "${IMAGE_REF}" | gzip > "${OUT_DIR}/media_app_${IMAGE_REF##*:}.tar.gz"
fi

SUMS="$(mktemp)"
(
  cd "${OUT_DIR}"
  find . -maxdepth 1 -type f -printf '%f\n' | LC_ALL=C sort | xargs sha256sum > "${SUMS}"
)
mv "${SUMS}" "${OUT_DIR}/SHA256SUMS"
chmod 644 "${OUT_DIR}/SHA256SUMS"
