import { serverDatabaseFile } from "~/database/current.server"
import type { View } from "~/search/conditions"
import { readViewBody } from "~/search/view-request"
import { loadView } from "~/search/view.server"

import type { Route } from "./+types/result"

const VIEWS: readonly View[] = ["patients", "samples"]

/**
 * The result of a view, for the query of the URL of the view and for the state of the
 * browser in the body of the request. The answer is JSON, also for a URL with a problem
 * and for an app without data.
 */
export async function action({ request, params }: Route.ActionArgs) {
  const view = VIEWS.find((candidate) => candidate === params.view)
  if (view === undefined) return new Response("The address is not the result of a view.", { status: 404 })
  let value: unknown
  try {
    value = await request.json()
  } catch {
    value = undefined
  }
  const body = readViewBody(value)
  if (body === null) return new Response("The body of the request is not a request for the result of a view.", { status: 400 })
  const response = await loadView(serverDatabaseFile(), view, new URL(request.url).searchParams, body, null)
  return Response.json(response.data, { status: response.httpStatus })
}
