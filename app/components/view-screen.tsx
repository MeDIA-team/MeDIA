import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useLocation, useNavigate, useNavigation, useRevalidator } from "react-router"

import { browserTexts } from "~/browser-storage"
import { chosenColumns, sameColumns, tokensOf } from "~/search/columns"
import type { Column, View } from "~/search/conditions"
import { localDate } from "~/search/periods"
import { hrefAfterColumns, hrefOf, matchingIdsHref, readState, tsvHref, withSelectedPatients, type UrlState } from "~/search/state"
import { COLUMNS_KEY, parseColumns, writeColumns } from "~/search/stored-columns"
import { onTsvProblem, storedTsvBody, type TsvRows } from "~/search/tsv-request"
import { ResponseError, requestMatchingIds } from "~/search/view-request"
import type { ViewData, ViewResult } from "~/search/view.server"

import { Button, ButtonLink } from "./button"
import { ColumnsPane } from "./columns-pane"
import { ConditionsPane } from "./conditions-pane"
import { DataTable } from "./data-table"
import { EXPORT_PROBLEM_TEXT, ExportTsv, exportText } from "./export-tsv"
import { SelectionBar } from "./selection-bar"
import { TableFoot, TableTools } from "./table-tools"
import { TopBar } from "./top-bar"
import { useSelection, useStoredSelection } from "./use-selection"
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
 * The result of a view: the Conditions pane, the table with its counts and with the
 * selected rows, and the Columns pane.
 *
 * The columns of the table are in the storage of the browser, and the table has the
 * columns of its request. After the columns in the storage change, in this tab or in
 * another tab, the view asks for the result again. The view also asks again after the
 * selected patients change in another tab, while the result has only the samples of the
 * selected patients.
 *
 * Each of the two TSV exports has its button next to the number of its rows: all
 * matching rows next to the counts in the Conditions pane, and the selected rows in the
 * line of the selected rows. The part with the table then has two lines above the table:
 * the selected rows, and the order and the pages of the table.
 *
 * The result has the height of its place in the window. The two panes and the table
 * scroll one by one, so that the conditions, the counts, the selected rows, and the pages
 * of the table stay in sight while a person reads the rows. The pages are above the table
 * and below the table.
 *
 * @param patientsText The text of the storage with the selected patients whose ids the request of the result had, or `null` for a request without ids.
 */
function Result({ data, result, state, patientsText }: { data: Ready, result: ViewResult, state: UrlState, patientsText: string | null }) {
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
    else void navigate(href, { replace: true })
  }, [inTable, stored, view, state, chosen, revalidate, navigate])

  const choose = (columns: readonly Column[]): void => {
    setRefused(!writeColumns(browserTexts, view, tokensOf(config, view, columns)))
  }

  const patients = useStoredSelection("patients")
  // The condition of the result, and not of the URL that the app moves to: the request for that URL has the ids of the storage.
  const onlySelectedPatients = view === "samples" && data.state.selectedPatients
  // The text of the last request for other patients. The view asks one time for one text.
  const askedPatients = useRef<{ text: string | null } | null>(null)
  useEffect(() => {
    if (!onlySelectedPatients || patients.text === patientsText) {
      askedPatients.current = null
      return
    }
    if (askedPatients.current?.text === patients.text) return
    askedPatients.current = { text: patients.text }
    void revalidate()
  }, [onlySelectedPatients, patients.text, patientsText, revalidate])

  const selection = useSelection(view, (signal) => {
    const selectedPatients = view === "samples" && state.selectedPatients ? [...patients.ids] : []
    return requestMatchingIds(matchingIdsHref(view, state), { selectedPatients }, signal)
  })

  const matching = view === "patients" ? result.counts.patients : result.counts.samples
  const [exportFailed, setExportFailed] = useState(false)
  useEffect(() => onTsvProblem(() => {
    setExportFailed(true)
  }), [])
  const exportOf = (rows: TsvRows): ReactNode => {
    const text = exportText(view, rows, rows === "matching" ? matching : selection.ids.size)
    return (
      <ExportTsv
        view={view}
        rows={rows}
        href={tsvHref(view, state)}
        body={() => storedTsvBody(view, rows, state.selectedPatients, new Date())}
        noColumn={chosen.length === 0}
        onPress={() => {
          setExportFailed(false)
        }}
        // The button of the selected rows is next to the number of selected rows, so its text is short.
        label={rows === "selected" ? text : undefined}
      >
        {rows === "selected" ? "Export TSV" : text}
      </ExportTsv>
    )
  }

  return (
    <div className="grid h-full grid-cols-[20rem_minmax(0,1fr)_16rem] grid-rows-[minmax(0,1fr)] items-start gap-3">
      <ConditionsPane view={view} config={config} state={state} counts={result.counts} valueCounts={result.valueCounts} selectedPatients={patients.ids.size} today={localDate(new Date())} exportMatching={exportOf("matching")} />
      <section className="flex max-h-full flex-col rounded-lg border border-gray-200 bg-white">
        {exportFailed && <p role="alert" className="flex-none border-b border-gray-100 px-3 py-2 text-fs-tiny text-red-700">{EXPORT_PROBLEM_TEXT}</p>}
        <SelectionBar
          view={view}
          count={selection.ids.size}
          matching={matching}
          selectingAll={selection.selectingAll}
          canUndo={selection.canUndo}
          problem={selection.problem}
          samplesHref={view === "patients" ? hrefOf("samples", withSelectedPatients(state, true)) : null}
          exportSelected={exportOf("selected")}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          onUndo={selection.undo}
        />
        <TableTools view={view} config={config} state={state} columns={result.columns} page={result.page} lastPage={result.lastPage} total={matching} />
        <DataTable config={config} state={state} result={result} rowsOf={hrefOf(view, data.state)} selection={selection} noSelectedPatient={view === "samples" && state.selectedPatients && patients.ids.size === 0} />
        <TableFoot view={view} state={state} page={result.page} lastPage={result.lastPage} total={matching} />
      </section>
      <ColumnsPane view={view} config={config} metaFields={metaFields} chosen={chosen} refused={refused} onChoose={choose} />
    </div>
  )
}

function Content({ data, state, patientsText }: { data: ViewData, state: UrlState | null, patientsText: string | null }) {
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
          <p><ButtonLink to={`/${data.view}`}>Open the view without conditions</ButtonLink></p>
        </Notice>
      )
    case "ready":
      return <Result data={data} result={data.result} state={state ?? data.state} patientsText={patientsText} />
  }
}

/**
 * The frame of a view, in the colors of the view: the bar at the top, and the content.
 *
 * The frame has the height of the window, and the bar stays at the top. A content that
 * is higher than its place scrolls below the bar.
 */
function Frame({ view, hrefs, busy, children }: { view: View, hrefs: Record<View, string>, busy: boolean, children: ReactNode }) {
  return (
    <div data-view={view} className="flex h-dvh flex-col bg-gray-100 text-fs-body text-gray-800">
      <TopBar view={view} hrefs={hrefs} />
      <main className="group/view min-h-0 flex-1 overflow-y-auto p-3" aria-busy={busy}>
        {children}
      </main>
    </div>
  )
}

/**
 * A view: the bar at the top, and the result of the request or the reason for no result.
 *
 * @param patientsText The text of the storage with the selected patients whose ids the request had, or `null` for a request without ids.
 */
export function ViewScreen({ data, patientsText }: { data: ViewData, patientsText: string | null }) {
  const navigation = useNavigation()
  const revalidator = useRevalidator()
  const state = data.status === "ready" ? linkState(data, navigation.location) : null
  // Without a state, the links have no conditions.
  const hrefs = state !== null
    ? { patients: hrefOf("patients", state), samples: hrefOf("samples", state) }
    : { patients: "/patients", samples: "/samples" }
  return (
    <Frame view={data.view} hrefs={hrefs} busy={navigation.state === "loading" || revalidator.state === "loading"}>
      <Content data={data} state={state} patientsText={patientsText} />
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

/**
 * A view whose request for the result failed.
 *
 * A person cannot correct the columns in the storage of the browser, and the same request
 * fails again if the columns are the reason for the failure, so the view offers the
 * default columns. A URL that is too long for the web server is not such a reason: the
 * columns are in the body of the request.
 *
 * @param error The failure of the request.
 */
export function ViewFailed({ view, error }: { view: View, error: unknown }) {
  const { search } = useLocation()
  const { revalidate, state } = useRevalidator()
  const longUrl = error instanceof ResponseError && error.status === 431
  return (
    <Frame view={view} hrefs={{ patients: `/patients${search}`, samples: `/samples${search}` }} busy={state === "loading"}>
      <Notice title="The view failed to load.">
        {longUrl
          ? <p>The URL is too long for the web server. Go back to the page before, and remove conditions.</p>
          : (
              <>
                <p>Open this page again. If the view fails again, then return to the default columns.</p>
                <p>
                  <Button
                    icon="rotate-ccw"
                    onPress={() => {
                      writeColumns(browserTexts, view, null)
                      void revalidate()
                    }}
                  >
                    Reset the columns
                  </Button>
                </p>
              </>
            )}
      </Notice>
    </Frame>
  )
}
