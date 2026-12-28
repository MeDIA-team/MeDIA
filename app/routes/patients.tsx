import { data } from "react-router"

import { ViewScreen } from "~/components/view-screen"
import { serverDatabaseFile } from "~/database/current.server"
import { loadView } from "~/search/view.server"

import type { Route } from "./+types/patients"

export function meta() {
  return [{ title: "Patients | MeDIA" }]
}

export async function loader({ request }: Route.LoaderArgs) {
  const response = await loadView(serverDatabaseFile(), "patients", new URL(request.url).searchParams, null)
  return data(response.data, { status: response.httpStatus })
}

export default function Patients({ loaderData }: Route.ComponentProps) {
  return <ViewScreen data={loaderData} />
}
