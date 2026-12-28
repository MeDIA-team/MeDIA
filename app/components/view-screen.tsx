import type { ReactNode } from "react"
import { Link, useNavigation } from "react-router"

import { hrefOf } from "~/search/state"
import type { ViewData } from "~/search/view.server"

import { CountsSummary } from "./counts"
import { DataTable } from "./data-table"
import { Pager } from "./pager"
import { TopBar } from "./top-bar"

function Notice({ title, children }: { title: string, children: ReactNode }) {
  return (
    <section className="mx-auto max-w-3xl rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

function Content({ data }: { data: ViewData }) {
  switch (data.status) {
    case "missing":
      return (
        <Notice title="The app has no data.">
          <p>
            {"Load a config file and an entry file with the command "}
            <code>data:load</code>
            . Then open this page again.
          </p>
        </Notice>
      )
    case "otherFormat":
      return (
        <Notice title="The app cannot read the database file.">
          <p>
            {"Another version of the app wrote the database file. Load the config file and the entry file again with the command "}
            <code>data:load</code>
            {" of this version."}
          </p>
        </Notice>
      )
    case "invalidUrl":
      return (
        <Notice title="The URL does not fit the loaded data.">
          <p>The view shows no result, because a result without these parts would belong to other conditions than the conditions in the URL.</p>
          <ul className="list-disc pl-5">
            {data.problems.map((problem, index) => <li key={index}>{problem}</li>)}
          </ul>
          <p><Link to={`/${data.view}`} className="text-view underline">Open the view without conditions</Link></p>
        </Notice>
      )
    case "ready": {
      const { view, config, state, result } = data
      // Only the browser has the ids of the selected patients, so the server has no result for this condition.
      if (result === null) return <p className="rounded-lg border border-gray-200 bg-white p-6 text-gray-500">Loading the samples of the selected patients…</p>
      return (
        <section className="rounded-lg border border-gray-200 bg-white">
          <div className="border-b border-gray-100 px-3 py-2">
            <CountsSummary view={view} counts={result.counts} />
          </div>
          <DataTable config={config} state={state} result={result} />
          <Pager view={view} state={state} page={result.page} lastPage={result.lastPage} total={view === "patients" ? result.counts.patients : result.counts.samples} />
        </section>
      )
    }
  }
}

/** A view: the bar at the top, and the result of the request or the reason for no result. */
export function ViewScreen({ data }: { data: ViewData }) {
  const navigation = useNavigation()
  // Without a state, the links have no conditions.
  const hrefs = data.status === "ready"
    ? { patients: hrefOf("patients", data.state), samples: hrefOf("samples", data.state) }
    : { patients: "/patients", samples: "/samples" }
  return (
    <div data-view={data.view} className="min-h-screen bg-gray-100 text-[13px] leading-snug text-gray-800">
      <TopBar view={data.view} hrefs={hrefs} />
      <main className={`p-3 transition-opacity ${navigation.state === "loading" ? "opacity-60" : ""}`} aria-busy={navigation.state === "loading"}>
        <Content data={data} />
      </main>
    </div>
  )
}
