# Release

This document describes the content of a release and the procedure to create a release.

## Content of a release

The `release` workflow (`.github/workflows/release.yml`) creates the following items.

| Item | Description |
|---|---|
| App image | `ghcr.io/media-team/media_app:<image tag>`, the `runtime` stage of `Dockerfile`. The image tag is the short hash of the commit that the workflow builds. |
| Git tag | `<date>-<image tag>`, on the commit that the workflow builds. The date is in Coordinated Universal Time (UTC). |
| GitHub release | A release with the name of the Git tag, the generated notes, and the release files. |

The release files are as follows. `bin/release_assets.sh` creates the files. [deployment.md](deployment.md) describes how to deploy the app from the files.

| File | Content |
|---|---|
| `compose.yml` | `compose.yml` of the repository, with the image tag of the release in the line of the image |
| `media_app_<image tag>.tar.gz` | The app image. Load the file with `docker load`. |
| `config.schema.json` | The JSON Schema of the config file |
| `SHA256SUMS` | The checksums of the files |

## Create a release

1. Merge the changes into `master`, and confirm that the `test` workflow passes on `master`.
2. Run the `release` workflow on `master`.

   ```bash
   gh workflow run release.yml --ref master
   ```

## Check the workflow without a release

If you change the workflow or `bin/release_assets.sh`, then run the workflow with `dry_run`. A dry run builds the image and the release files, and uploads the release files as a workflow artifact. A dry run pushes no image, and creates no Git tag and no release.

```bash
gh workflow run release.yml --ref <branch> -f dry_run=true
```

The `test` workflow also runs `bin/release_assets.sh` on every push to `master` and on every pull request ([development.md](development.md)).

## Constraints

- The `media_app` package on ghcr.io must give this repository the Write role. The setting is "Manage Actions access" in the settings of the package. Only an owner of the organization can change the setting. If the repository does not have the role, then the push of the image fails.
- The workflow creates a release only from `master`. On another branch, the workflow runs only with `dry_run`.
- In the repository, the line of the image in `compose.yml` has the tag `dev`. The tag `dev` is the name of an image that Docker Compose builds from the sources. `bin/release_assets.sh` writes the image tag of the release into this line, because a deployment has no other place for the image tag. Therefore, the `compose.yml` of a release differs from the `compose.yml` of the Git tag in this line. If you change the form of the line, then change the script.
- The `compose.yml` of a release must start the app without another file of the repository, because a deployment has only the release files. If you make `compose.yml` read another file, then add the file to the release files. The `test` workflow starts the app from the release files in an empty directory.
- If you run the workflow two times on the same commit and the same day, then the second run fails before the push of the image, because the release tag exists.
