// Starts the web server of the production image. The web server answers with the build
// of the app in the directory in which the process runs.
//
// Usage: npm start

import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

import type { ServerBuild } from "react-router"

import { settingsOf } from "./settings"

const SERVER_BUILD = "build/server/index.js"

const result = settingsOf(process.env)

if ("errors" in result) {
  for (const error of result.errors) console.error(error)
  console.error("The web server did not start.")
  process.exitCode = 1
} else {
  const { port, basicAuth } = result.settings
  // React chooses the code for production or for development when a module first loads
  // React. Therefore, the modules that load React are loaded after this line.
  process.env.NODE_ENV ??= "production"
  const { createRequestHandler } = await import("@react-router/express")
  const { createApp } = await import("./app")
  const build = await import(pathToFileURL(resolve(SERVER_BUILD)).href) as ServerBuild

  const app = createApp({
    basicAuth,
    clientDirectory: resolve(build.assetsBuildDirectory),
    handler: createRequestHandler({ build, mode: process.env.NODE_ENV }),
    log: (line) => process.stdout.write(line),
  })
  const server = app.listen(port, (error) => {
    if (error !== undefined) throw error
    console.log(`The web server listens on the port ${port}, ${basicAuth.enabled ? "with" : "without"} Basic authentication.`)
  })
  // After the signal, the web server accepts no connection, and the process ends when
  // the answers on their way are complete.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      server.close()
    })
  }
}
