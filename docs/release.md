# Release

This document describes the content of a release and the procedure to create a release.

## Content of a release

The `release` workflow (`.github/workflows/release.yml`) creates the following items.

| Item | Description |
|---|---|
| App image | `ghcr.io/media-team/media_app:<image tag>`. The image tag is the short hash of the commit that the workflow builds. |
| Commit of `.env` | A commit on `master` that sets `MEDIA_DOCKER_IMAGE_TAG` in `.env` to the image tag. `docker-compose.yml` reads the image tag from `.env`. |
| Git tag | `<date>-<image tag>`, on the commit of `.env`. The date is in Coordinated Universal Time (UTC). |
| GitHub release | A release with the name of the Git tag, the generated notes, and the release files. |

The release files are as follows. `bin/release_assets.sh` creates the files.

| File | Content |
|---|---|
| `media_<release tag>_compose.tar.gz` | `docker-compose.yml`, `.env`, and the Elasticsearch settings that `docker-compose.yml` mounts |
| `media_app_<image tag>.tar.gz` | The app image. Load the file with `docker load`. |
| `config.schema.json` | The JSON Schema of the config file |
| `SHA256SUMS` | The checksums of the files |

## Create a release

1. Merge the changes into `master`, and confirm that the `test` workflow passes on `master`.
2. Run the `release` workflow on `master`.

   ```bash
   gh workflow run release.yml --ref master
   ```

3. After the workflow passes, pull `master`. The workflow pushes the commit of `.env`.

## Check the workflow without a release

If you change the workflow or `bin/release_assets.sh`, then run the workflow with `dry_run`. A dry run builds the image and the release files, uploads the release files as a workflow artifact, and pushes nothing.

```bash
gh workflow run release.yml --ref <branch> -f dry_run=true
```

The `test` workflow also runs `bin/release_assets.sh` on every pull request.

## Constraints

- The `media_app` package on ghcr.io must give this repository the Write role. The setting is "Manage Actions access" in the settings of the package. Only an owner of the organization can change the setting. If the repository does not have the role, then the push of the image fails.
- The workflow creates a release only from `master`. On another branch, the workflow runs only with `dry_run`.
- The Git tag is on the commit of `.env`, not on the commit that the workflow builds. Therefore, the tree of a release tag refers to the image of the release.
- A commit that the workflow pushes does not start the `test` workflow. GitHub does not start a workflow for a push with the token of a workflow.
- If you run the workflow two times on the same commit and the same day, then the second run fails before the push of the image, because the release tag exists.
