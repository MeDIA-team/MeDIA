import { serverDatabaseFile } from "~/database/current.server"
import { VIEWS } from "~/search/conditions"
import { bodyOf, readSelectionBody } from "~/search/view-request"
import { loadMatchingIds } from "~/search/view.server"

import type { Route } from "./+types/matching-ids"

/**
 * The ids of all rows of a view that match the conditions of the query of the URL. The
 * request is a POST, because the body has the ids of the selected patients. The answer
 * is JSON, also for a URL with a problem and for an app without data.
 */
export async function action({ request, params }: Route.ActionArgs) {
  const view = VIEWS.find((candidate) => candidate === params.view)
  if (view === undefined) return new Response("The address is not the matching rows of a view.", { status: 404 })
  const body = readSelectionBody(await bodyOf(request))
  if (body === null) return new Response("The body of the request is not a request for the ids of the matching rows.", { status: 400 })
  const response = await loadMatchingIds(serverDatabaseFile(), view, new URL(request.url).searchParams, body)
  return Response.json(response.data, { status: response.httpStatus })
}
