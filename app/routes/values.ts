import { data } from "react-router"

import { serverDatabaseFile } from "~/database/current.server"
import { loadValues } from "~/search/view.server"

import type { Route } from "./+types/values"

/** The values of a field that contain a text, for the Conditions pane of a view. */
export async function loader({ request }: Route.LoaderArgs) {
  const response = await loadValues(serverDatabaseFile(), new URL(request.url).searchParams, null)
  return data(response.data, { status: response.httpStatus })
}
