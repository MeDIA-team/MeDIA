import type { ReactNode } from "react"
import { Link, useNavigation } from "react-router"

import { hrefOf, readState, type UrlState } from "~/search/state"
import type { ViewData } from "~/search/view.server"

import { ConditionChips } from "./condition-chips"
import { ConditionsPane } from "./conditions-pane"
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

type Ready = Extract<ViewData, { status: "ready" }>

const VIEW_PATHS = ["/patients", "/samples"]

/**
 * The state that the links and the inputs of a view start from.
 *
 * While the app moves to another URL of a view, the state is the state of that URL, and
 * not the state of the result on the page. A person who changes a second condition before
 * the result of the first change arrives then keeps the first change. The checkbox of a
 * choice also changes at once.
 *
 * @param next The address that the app moves to, or `undefined` while the app does not move.
 */
export function linkState(data: Ready, next: { pathname: string, search: string } | undefined): UrlState {
  if (next === undefined || !VIEW_PATHS.includes(next.pathname)) return data.state
  const read = readState(data.config, data.metaFields, new URLSearchParams(next.search))
  return read.ok ? read.state : data.state
}

function Content({ data, state }: { data: ViewData, state: UrlState | null }) {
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
      const { view, config, result } = data
      const shown = state ?? data.state
      // Only the browser has the ids of the selected patients, so the server has no result for this condition.
      if (result === null) return <p className="rounded-lg border border-gray-200 bg-white p-6 text-gray-500">Loading the samples of the selected patients…</p>
      return (
        <div className="grid grid-cols-[290px_minmax(0,1fr)] items-start gap-3">
          <ConditionsPane view={view} config={config} state={shown} valueCounts={result.valueCounts} />
          <section className="rounded-lg border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-3 py-2">
              <CountsSummary view={view} counts={result.counts} />
            </div>
            <ConditionChips view={view} config={config} state={shown} />
            <DataTable config={config} state={shown} result={result} />
            <Pager view={view} state={shown} page={result.page} lastPage={result.lastPage} total={view === "patients" ? result.counts.patients : result.counts.samples} />
          </section>
        </div>
      )
    }
  }
}

/** A view: the bar at the top, and the result of the request or the reason for no result. */
export function ViewScreen({ data }: { data: ViewData }) {
  const navigation = useNavigation()
  const state = data.status === "ready" ? linkState(data, navigation.location) : null
  // Without a state, the links have no conditions.
  const hrefs = state !== null
    ? { patients: hrefOf("patients", state), samples: hrefOf("samples", state) }
    : { patients: "/patients", samples: "/samples" }
  return (
    <div data-view={data.view} className="min-h-screen bg-gray-100 text-[13px] leading-snug text-gray-800">
      <TopBar view={data.view} hrefs={hrefs} />
      <main className={`p-3 transition-opacity ${navigation.state === "loading" ? "opacity-60" : ""}`} aria-busy={navigation.state === "loading"}>
        <Content data={data} state={state} />
      </main>
    </div>
  )
}
