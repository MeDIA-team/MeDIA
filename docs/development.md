# Development

This document describes how to run MeDIA on your machine and how to check a change. [testing.md](testing.md) defines the rules of the tests.

You need only Docker and Docker Compose. Run every development command in the `app` container. The Node.js modules are in a named volume. If you run `npm` on the host, then the modules on the host differ from the modules in the container.

## First start

```bash
cp env.dev .env                                      # Copy the settings for development.
docker compose run --rm --no-deps app npm install    # Install the dependencies into the named volume.
docker compose up -d                                 # Start the app.
```

- The line `COMPOSE_FILE` in `.env` layers `compose.dev.yml` on `compose.yml`. With the line, the `app` container runs the dev server from the sources on a bind mount. Without the line, Docker Compose builds and runs the production image.
- The app is at `http://localhost:8080`. To change the address or the port on the host, set `MEDIA_BIND_HOST` or `MEDIA_PORT` in `.env` ([overview.md](overview.md)).
- To start again from the beginning, remove the volumes with `docker compose --profile e2e down -v`, build the image again with `docker compose build --pull --no-cache app`, and then do the three steps again. Without the profile, Docker Compose does not remove the volume of the `e2e` service.

## Example data

The app has no data until you load a config file and an entry file ([commands.md](commands.md)). To work without the data of a site, create synthetic data and load the data:

```bash
docker compose exec app npx tsx tests/example-data.ts data/example                                # Write config.json and data.jsonl into data/example/.
docker compose exec app npm run data:load -- data/example/config.json data/example/data.jsonl     # Load the two files.
```

- The arguments of the script are `<output directory> [<number of patients> [<seed>]]`. The default is 1000 patients and the seed 1.
- The same number of patients and the same seed give the same two files. Therefore, a test can count an expected value from the same data entries (`exampleEntries` in `tests/example-data.ts`).

## Daily commands

```bash
docker compose exec app npm run typecheck    # Check the types.
docker compose exec app npm run lint         # Check the code and the format with ESLint. To fix the errors, run npm run lint:fix.
docker compose exec app npm test             # Run the unit tests and the property tests.
docker compose exec app npm run build        # Build the app for production.
```

- Before a commit, run `typecheck`, `lint`, and `test`. If you change a route, then also run `build`, because the production image runs the output of the same build.
- The lint reads the types of the routes in `.react-router/`. The type check and the dev server write the types. Therefore, in a new checkout, run `typecheck` before `lint`.
- If the `app` container is not running, then run a command one time with `docker compose run --rm --no-deps app <command>`.
- If you change `Dockerfile` or a `compose*.yml` file, then create the image and the container again with `docker compose build app` and `docker compose up -d app`.

To check the production image on your machine, set `COMPOSE_FILE` for one command. The value in the shell replaces the value in `.env`.

```bash
COMPOSE_FILE=compose.yml docker compose up -d --build    # Build and run the production image.
docker compose up -d                                     # Return to the dev server.
```

The dev server has no Basic authentication, and does not read the variables of the Basic authentication ([overview.md](overview.md)). Only the web server of the production image has the authentication. To check the authentication, set the three variables in `.env`, and run the production image.

## Dependencies and images

```bash
docker compose build --pull                                            # Pull the base image, and build the image again.
docker compose exec app npx npm-check-updates -u --reject typescript   # Set the dependencies in package.json to the latest versions, including major versions.
docker compose exec app npm install                                    # Update package-lock.json.
docker compose restart app                                             # Make the dev server load the new modules.
```

- Update `typescript` only to a version that the peer dependency of `typescript-eslint` includes.
- If the version of `@playwright/test` changes, then set the tag of the image of the `e2e` service in `compose.dev.yml` to the same version. `@playwright/test` starts only the browsers of its own version, and the image has the browsers of the version in the tag. If the two versions differ, then `scripts/compose.test.ts` fails.

## End-to-end tests

The end-to-end (e2e) tests drive a browser against a running instance ([testing.md](testing.md)). The `e2e` service has the browsers. The `e2e` service starts only if you give the profile `e2e`.

```bash
docker compose --profile e2e run --rm e2e                                   # Run the tests against the dev server.
docker compose --profile e2e run --rm --no-deps e2e                         # Run the tests against the production image that runs as the app container.
docker compose --profile e2e run --rm -e MEDIA_E2E_BASE_URL=<origin> e2e    # Run the tests against another instance.
```

- Start the `app` container first. The `e2e` container shares the network of the `app` container, so `http://localhost:8080` in the `e2e` container is the app.
- Load the synthetic data of [Example data](#example-data) first, with the default number of patients and the default seed. The tests count each expected value from the same data entries, so the tests fail with other data ([testing.md](testing.md)).
- To run the tests against the production image, give `--no-deps`. Without `--no-deps`, Docker Compose replaces the production image with the dev server before the tests start, because `.env` describes the dev server.
- If the instance has Basic authentication, then set `MEDIA_E2E_BASIC_USER` and `MEDIA_E2E_BASIC_PASS` in `.env`, or give the two variables with `-e`. With the two variables, the tests also check that the instance refuses a request without the credentials ([testing.md](testing.md)).
- If a test fails, then Playwright writes a trace of the test into `test-results/`.

## Checks of the `test` workflow

The `test` workflow (`.github/workflows/test.yml`) runs on every push to `master` and on every pull request. The workflow runs the commands of this document in the same containers.

1. In the `app` container of the dev image, the workflow runs the type check, the lint, and the unit tests.
2. The workflow runs the e2e tests only against the production image, because a release has the production image and not the dev server. The workflow runs all e2e tests with Basic authentication. Then the workflow runs the tests of the authentication (`tests/e2e/auth.spec.ts`) without Basic authentication.
3. The workflow creates the release files with `bin/release_assets.sh`, and starts the app from the release files in an empty directory ([release.md](release.md)).

If an e2e test fails, then the workflow uploads `test-results/` as a workflow artifact.
