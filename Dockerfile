# No stage sets USER, so the containers run as root. With rootless Docker, root in a
# container is the host user who starts the container. Therefore, the files that a
# container writes to a bind mount belong to that host user.
FROM docker.io/library/node:26-trixie-slim AS node
ENV NODE_ENV=development
WORKDIR /app

# Development. compose.dev.yml mounts the sources on /app and keeps the modules in a
# named volume, so the image has no sources and no modules.
FROM node AS dev
CMD ["npm", "run", "dev"]

FROM node AS deps
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
RUN npm run build

# The production dependencies have a stage of their own, so that the cache of npm does
# not go into the runtime image.
FROM node AS production-deps
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund

# The image that a deployment runs: the build output, the production dependencies, and
# the sources of the web server and of the commands. tsx runs the web server and the
# commands from the sources, so the image has the sources that the commands import. The
# command of the image starts the web server with node, and tsx only loads the sources.
# npm does not pass the stop signal to the web server. The command tsx runs the web
# server in a child process, and ends the child process if the web server is busy when
# the stop signal arrives.
#
# npm runs the commands. Without NPM_CONFIG_UPDATE_NOTIFIER, npm asks the registry of npm
# for a newer version of npm, and on a host without a connection to the internet, a
# command that is complete can wait for the answer before the command ends.
FROM node AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    PATH=/app/node_modules/.bin:$PATH
COPY --from=production-deps /app/package.json /app/package-lock.json ./
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY tsconfig.json ./
COPY app ./app
COPY scripts ./scripts
COPY server ./server
EXPOSE 8080
CMD ["node", "--import", "tsx", "server/main.ts"]
