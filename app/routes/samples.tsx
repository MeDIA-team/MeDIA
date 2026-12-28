import { data } from "react-router"

import { ViewScreen } from "~/components/view-screen"
import { serverDatabaseFile } from "~/database/current.server"
import { loadView } from "~/search/view.server"

import type { Route } from "./+types/samples"

export function meta() {
  return [{ title: "Samples | MeDIA" }]
}

export async function loader({ request }: Route.LoaderArgs) {
  const response = await loadView(serverDatabaseFile(), "samples", new URL(request.url).searchParams, null)
  return data(response.data, { status: response.httpStatus })
}

export default function Samples({ loaderData }: Route.ComponentProps) {
  return <ViewScreen data={loaderData} />
}
