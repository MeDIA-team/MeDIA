import { join } from "node:path"

import compression from "compression"
import express, { type Express, type RequestHandler } from "express"
import morgan from "morgan"

import { requireBasicAuth } from "./basic-auth"
import type { BasicAuth } from "./settings"

export interface AppOptions {
  basicAuth: BasicAuth
  /** The directory with the files of the build that a browser loads. */
  clientDirectory: string
  /** The handler of the app. The handler answers every request that is not a request for a file. */
  handler: RequestHandler
  /** Receives one line for each request that the handler of the app answers. */
  log: (line: string) => void
}

/**
 * Creates the web server. The Basic authentication is the first middleware, so that
 * no later middleware answers a request without the credentials. The middleware of
 * the files answers without the handler of the app, so an authentication in the app
 * would not cover the files.
 *
 * No middleware reads the body of a request. The app reads the body as a stream, so
 * the web server has no limit on the size of a body.
 */
export function createApp({ basicAuth, clientDirectory, handler, log }: AppOptions): Express {
  const app = express()
  app.disable("x-powered-by")
  app.use(requireBasicAuth(basicAuth))
  app.use(compression())
  // The name of a file in `assets/` has a hash of the content, so a browser can keep the file.
  app.use("/assets", express.static(join(clientDirectory, "assets"), { immutable: true, maxAge: "1y" }))
  app.use(express.static(clientDirectory))
  app.use(morgan("tiny", { stream: { write: log } }))
  app.use(handler)
  return app
}
