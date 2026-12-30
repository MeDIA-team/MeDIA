import { serverDatabaseFile } from "~/database/current.server"
import { VIEWS } from "~/search/conditions"
import { formBodyOf, readTsvBody, tsvFileName } from "~/search/tsv-request"
import { loadTsv, type TsvData } from "~/search/view.server"

import type { Route } from "./+types/tsv"

/** The text of the answer to a request that gets no file. The page shows its own text, so this text is for a person who reads the response. */
function refusalText(refusal: Exclude<TsvData, { status: "ready" }>): string {
  switch (refusal.status) {
    case "invalidUrl":
      return ["The URL does not fit the loaded data.", ...refusal.problems].join("\n")
    case "missing":
      return "The app has no data."
    case "otherFormat":
      return "The app cannot read the database file."
  }
}

/**
 * The TSV export of a view as a file, for the query of the URL of the view and for the
 * state of the browser in the body of the request.
 *
 * The request is the POST of a form, and the browser saves the response as a file. The
 * body of the response is the export in parts, so the web server never has the whole file
 * in its memory. An answer without a file is text with the status of the problem.
 */
export async function action({ request, params }: Route.ActionArgs) {
  const view = VIEWS.find((candidate) => candidate === params.view)
  if (view === undefined) return new Response("The address is not the TSV export of a view.", { status: 404 })
  const body = readTsvBody(await formBodyOf(request))
  if (body === null) return new Response("The body of the request is not a request for a TSV export.", { status: 400 })
  const { httpStatus, data } = await loadTsv(serverDatabaseFile(), view, new URL(request.url).searchParams, body)
  if (data.status !== "ready") return new Response(refusalText(data), { status: httpStatus })
  return new Response(data.file, {
    headers: {
      "Content-Type": "text/tab-separated-values; charset=utf-8",
      "Content-Disposition": `attachment; filename="${tsvFileName(view, body.rows === null ? "matching" : "selected", body.time)}"`,
    },
  })
}
