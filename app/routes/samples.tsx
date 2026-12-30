import { ViewFailed, ViewLoading, ViewScreen } from "~/components/view-screen"
import { requestStoredView } from "~/search/view-request"

import type { Route } from "./+types/samples"

export function meta() {
  return [{ title: "Samples | MeDIA" }]
}

/**
 * The route has no loader on the server: the columns of the view and the selected
 * patients are in the storage of the browser, so only the browser can ask for the result.
 */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return requestStoredView("samples", request)
}

export function HydrateFallback() {
  return <ViewLoading view="samples" />
}

export default function Samples({ loaderData }: Route.ComponentProps) {
  return <ViewScreen data={loaderData.data} patientsText={loaderData.patientsText} selectedText={loaderData.selectedText} />
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ViewFailed view="samples" error={error} />
}
