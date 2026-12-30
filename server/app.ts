import { EventEmitter } from "node:events"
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
 * Gives the response one listener of `drain`, which calls the listeners that the later
 * middleware adds. This middleware comes after `compression`.
 *
 * For a compressed response, `compression` adds a listener of `drain` to its stream in
 * place of the response, but removes no listener from the stream. Without this
 * middleware, the listeners of a large response stay on the stream, and Node.js writes
 * a warning to the log.
 */
const joinDrainListeners: RequestHandler = (_request, response, next) => {
  const drains = new EventEmitter()
  const on = response.on.bind(response)
  const off = response.off.bind(response)
  on("drain", () => drains.emit("drain"))
  response.on = (name: string, listener: () => void) => {
    if (name === "drain") drains.on(name, listener)
    else on(name, listener)
    return response
  }
  // `once` removes its listener with `removeListener`.
  response.off = response.removeListener = (name: string, listener: () => void) => {
    if (name === "drain") drains.off(name, listener)
    else off(name, listener)
    return response
  }
  next()
}

/**
 * Creates the web server. The Basic authentication is the first middleware, so that
 * no later middleware answers a request without the credentials. The middleware of
 * the files answers without the handler of the app, so an authentication in the app
 * would not cover the files.
 *
 * No middleware reads the body of a request, and no middleware limits the size of a
 * body. The app has the limit, so a route that reads a body must read the body with
 * the limit.
 */
export function createApp({ basicAuth, clientDirectory, handler, log }: AppOptions): Express {
  const app = express()
  app.disable("x-powered-by")
  app.use(requireBasicAuth(basicAuth))
  app.use(compression())
  app.use(joinDrainListeners)
  // The name of a file in `assets/` has a hash of the content, so a browser can keep the file.
  app.use("/assets", express.static(join(clientDirectory, "assets"), { immutable: true, maxAge: "1y" }))
  app.use(express.static(clientDirectory))
  app.use(morgan("tiny", { stream: { write: log } }))
  app.use(handler)
  return app
}
