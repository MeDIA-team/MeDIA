import { serverDatabaseFile } from "~/database/current.server"
import { VIEWS } from "~/search/conditions"
import { bodyOf, readViewBody } from "~/search/view-request"
import { loadView } from "~/search/view.server"

import type { Route } from "./+types/result"

/**
 * The result of a view, for the query of the URL of the view and for the state of the
 * browser in the body of the request. The answer is JSON, also for a URL with a problem
 * and for an app without data.
 */
export async function action({ request, params }: Route.ActionArgs) {
  const view = VIEWS.find((candidate) => candidate === params.view)
  if (view === undefined) return new Response("The address is not the result of a view.", { status: 404 })
  const body = readViewBody(await bodyOf(request))
  if (body === null) return new Response("The body of the request is not a request for the result of a view.", { status: 400 })
  const response = await loadView(serverDatabaseFile(), view, new URL(request.url).searchParams, body)
  return Response.json(response.data, { status: response.httpStatus })
}
