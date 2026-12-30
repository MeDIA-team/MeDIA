#!/usr/bin/env bash

set -euo pipefail

# Creates the files that are attached to a GitHub release.
#
# Usage: bash bin/release_assets.sh <output directory> <image tag>
#
#   <output directory>   The directory for the files. The script creates the directory.
#                        If the directory contains a file, then the script stops.
#   <image tag>          The tag of the app image of the release. The local Docker must
#                        have the image with this tag.
#
# Files:
#   compose.yml                    compose.yml of the repository, with the image tag in the
#                                  line of the image
#   config.schema.json             The JSON Schema of the config file
#   media_app_<image tag>.tar.gz   The app image. Load the file with `docker load`.
#   SHA256SUMS                     The checksums of the files above

if [[ $# -ne 2 ]]; then
  echo "Usage: bash bin/release_assets.sh <output directory> <image tag>" >&2
  exit 1
fi

OUT_DIR="$1"
IMAGE_TAG="$2"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && cd .. && pwd)"

IMAGE_NAME="ghcr.io/media-team/media_app"
# The line of the image in compose.yml of the repository.
DEV_IMAGE_LINE="    image: ${IMAGE_NAME}:dev"

# The pattern is the form of a tag of Docker.
if [[ ! "${IMAGE_TAG}" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "The image tag is not a tag of Docker: ${IMAGE_TAG}" >&2
  exit 1
fi

if ! docker image inspect "${IMAGE_NAME}:${IMAGE_TAG}" > /dev/null 2>&1; then
  echo "The local Docker does not have the image: ${IMAGE_NAME}:${IMAGE_TAG}" >&2
  exit 1
fi

# Without this check, a change to the line would create compose.yml of a release with the tag `dev`.
if [[ "$(grep -c -x -F -e "${DEV_IMAGE_LINE}" "${ROOT_DIR}/compose.yml")" != "1" ]]; then
  echo "compose.yml must have this line one time: ${DEV_IMAGE_LINE}" >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"
OUT_DIR="$(cd "${OUT_DIR}" && pwd)"

# SHA256SUMS lists every file in the directory, so a file of another run must not be there.
if [[ -n "$(find "${OUT_DIR}" -mindepth 1 -print -quit)" ]]; then
  echo "The output directory is not empty: ${OUT_DIR}" >&2
  exit 1
fi

# A deployment has no other place for the image tag, so compose.yml of a release has the image tag.
awk -v from="${DEV_IMAGE_LINE}" -v to="    image: ${IMAGE_NAME}:${IMAGE_TAG}" \
  '$0 == from { print to; next } { print }' "${ROOT_DIR}/compose.yml" > "${OUT_DIR}/compose.yml"

cp "${ROOT_DIR}/app/config.schema.json" "${OUT_DIR}/config.schema.json"

docker save "${IMAGE_NAME}:${IMAGE_TAG}" | gzip > "${OUT_DIR}/media_app_${IMAGE_TAG}.tar.gz"

SUMS="$(mktemp)"
(
  cd "${OUT_DIR}"
  find . -maxdepth 1 -type f -printf '%f\n' | LC_ALL=C sort | xargs sha256sum > "${SUMS}"
)
mv "${SUMS}" "${OUT_DIR}/SHA256SUMS"
chmod 644 "${OUT_DIR}/SHA256SUMS"
