import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Link, useLocation, useNavigate, useNavigation, useRevalidator } from "react-router"

import { browserTexts } from "~/browser-storage"
import { chosenColumns, sameColumns, tokensOf } from "~/search/columns"
import type { Column, View } from "~/search/conditions"
import { hrefAfterColumns, hrefOf, readState, type UrlState } from "~/search/state"
import { COLUMNS_KEY, parseColumns, writeColumns } from "~/search/stored-columns"
import type { ViewData, ViewResult } from "~/search/view.server"

import { ColumnsPane } from "./columns-pane"
import { ConditionChips } from "./condition-chips"
import { ConditionsPane } from "./conditions-pane"
import { CountsSummary } from "./counts"
import { DataTable } from "./data-table"
import { Pager } from "./pager"
import { TopBar } from "./top-bar"
import { useStoredText } from "./use-stored-text"

function Notice({ title, children }: { title: string, children: ReactNode }) {
  return (
    <section className="mx-auto max-w-3xl rounded-lg border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

function Waiting({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-gray-200 bg-white p-6 text-gray-500">{children}</p>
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

/**
 * The result of a view: the Conditions pane, the table with its counts, and the Columns pane.
 *
 * The columns of the table are in the storage of the browser, and the table has the
 * columns of its request. After the columns in the storage change, in this tab or in
 * another tab, the view asks for the result again.
 */
function Result({ data, result, state }: { data: Ready, result: ViewResult, state: UrlState }) {
  const { view, config, metaFields } = data
  const navigate = useNavigate()
  const { revalidate } = useRevalidator()
  const stored = useStoredText(COLUMNS_KEY[view])
  const chosen = useMemo(() => chosenColumns(config, metaFields, view, parseColumns(stored)), [config, metaFields, view, stored])
  const [refused, setRefused] = useState(false)

  const inTable = sameColumns(result.columns, chosen)
  // The stored text of the last request for other columns. The view asks one time for one text, also if the answer has other columns.
  const asked = useRef<{ stored: string | null } | null>(null)
  useEffect(() => {
    if (inTable) {
      asked.current = null
      return
    }
    if (asked.current?.stored === stored) return
    asked.current = { stored }
    const href = hrefAfterColumns(view, state, chosen)
    if (href === null) void revalidate()
    // The change of the columns is not a step of the history, so the change of the sort order is not a step either.
    else void navigate(href, { replace: true, preventScrollReset: true })
  }, [inTable, stored, view, state, chosen, revalidate, navigate])

  const choose = (columns: readonly Column[]): void => {
    setRefused(!writeColumns(browserTexts, view, tokensOf(config, view, columns)))
  }

  return (
    <div className="grid grid-cols-[290px_minmax(0,1fr)_230px] items-start gap-3">
      <ConditionsPane view={view} config={config} state={state} valueCounts={result.valueCounts} />
      <section className="rounded-lg border border-gray-200 bg-white">
        <div className="border-b border-gray-100 px-3 py-2">
          <CountsSummary view={view} counts={result.counts} />
        </div>
        <ConditionChips view={view} config={config} state={state} />
        <DataTable config={config} state={state} result={result} />
        <Pager view={view} state={state} page={result.page} lastPage={result.lastPage} total={view === "patients" ? result.counts.patients : result.counts.samples} />
      </section>
      <ColumnsPane view={view} config={config} metaFields={metaFields} chosen={chosen} refused={refused} onChoose={choose} />
    </div>
  )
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
    case "ready":
      // Only the browser has the ids of the selected patients, so a request without the ids has no result for this condition.
      if (data.result === null) return <Waiting>Loading the samples of the selected patients…</Waiting>
      return <Result data={data} result={data.result} state={state ?? data.state} />
  }
}

/** The frame of a view, in the colors of the view: the bar at the top, and the content. */
function Frame({ view, hrefs, busy, children }: { view: View, hrefs: Record<View, string>, busy: boolean, children: ReactNode }) {
  return (
    <div data-view={view} className="min-h-screen bg-gray-100 text-[13px] leading-snug text-gray-800">
      <TopBar view={view} hrefs={hrefs} />
      <main className={`p-3 transition-opacity ${busy ? "opacity-60" : ""}`} aria-busy={busy}>
        {children}
      </main>
    </div>
  )
}

/** A view: the bar at the top, and the result of the request or the reason for no result. */
export function ViewScreen({ data }: { data: ViewData }) {
  const navigation = useNavigation()
  const revalidator = useRevalidator()
  const state = data.status === "ready" ? linkState(data, navigation.location) : null
  // Without a state, the links have no conditions.
  const hrefs = state !== null
    ? { patients: hrefOf("patients", state), samples: hrefOf("samples", state) }
    : { patients: "/patients", samples: "/samples" }
  return (
    <Frame view={data.view} hrefs={hrefs} busy={navigation.state === "loading" || revalidator.state === "loading"}>
      <Content data={data} state={state} />
    </Frame>
  )
}

/**
 * A view before its first result. Only the browser has the columns of the view, so the
 * web server does not render a result, and the browser asks for the result.
 */
export function ViewLoading({ view }: { view: View }) {
  const { search } = useLocation()
  return (
    <Frame view={view} hrefs={{ patients: `/patients${search}`, samples: `/samples${search}` }} busy>
      <Waiting>{view === "patients" ? "Loading the patients…" : "Loading the samples…"}</Waiting>
    </Frame>
  )
}
