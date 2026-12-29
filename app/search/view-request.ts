import { browserTexts } from "../browser-storage"

import type { View } from "./conditions"
import { readColumns } from "./stored-columns"
import type { ViewData } from "./view.server"

/** The path of the address that answers a request for the result of a view. */
export function resultPath(view: View): string {
  return `/result/${view}`
}

/**
 * The state of the browser that a request for the result of a view has in its body. The
 * web server has no other way to get this state, because the state is not in the URL.
 */
export interface ViewBody {
  /** The texts of the chosen columns of the view, or `null` for a person who chose no columns. */
  columns: readonly string[] | null
}

/** The body of a request for the result of a view, or `null` for a value that the app does not send. */
export function readViewBody(value: unknown): ViewBody | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  const { columns = null } = value as { columns?: unknown }
  if (columns === null) return { columns: null }
  return Array.isArray(columns) && columns.every((item) => typeof item === "string") ? { columns } : null
}

/**
 * Asks the web server for the result of a view.
 *
 * @param search The query of the URL of the view, which has the conditions and the tables.
 * @param signal Ends the request, for a person who moves on before the answer arrives.
 */
export async function requestView(view: View, search: string, body: ViewBody, signal: AbortSignal): Promise<ViewData> {
  const response = await fetch(resultPath(view) + search, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })
  // The web server answers a request of the app with JSON, also for a URL with a problem and for an app without data.
  if (!(response.headers.get("Content-Type") ?? "").includes("application/json")) {
    throw new Error(`The web server answered the request for the result of the view with the status ${String(response.status)}.`)
  }
  return await response.json() as ViewData
}

/**
 * Asks the web server for the result of a view, with the state of this browser.
 *
 * @param request The request of the router for the address of the view.
 */
export function requestStoredView(view: View, request: Request): Promise<ViewData> {
  return requestView(view, new URL(request.url).search, { columns: readColumns(browserTexts, view) }, request.signal)
}
