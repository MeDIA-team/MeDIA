import { serverDatabaseFile } from "~/database/current.server"
import { bodyOf, readSelectionBody } from "~/search/view-request"
import { loadValues } from "~/search/view.server"

import type { Route } from "./+types/values"

/**
 * The values of a field that contain a text, for the Conditions pane of a view. The
 * request is a POST, because the body has the ids of the selected patients. The answer
 * is JSON, also for a URL with a problem and for an app without data.
 */
export async function action({ request }: Route.ActionArgs) {
  const body = readSelectionBody(await bodyOf(request))
  if (body === null) return new Response("The body of the request is not a request for the values of a field.", { status: 400 })
  const response = await loadValues(serverDatabaseFile(), new URL(request.url).searchParams, body)
  return Response.json(response.data, { status: response.httpStatus })
}
