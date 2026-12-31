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
import { EXPORT_PROBLEM_TEXT, ExportTsv, NO_COLUMN_TEXT, exportSelectedText, exportText, noRowText } from "./export-tsv"
import { formatCount } from "./counts"
import { UNITS } from "./labels"
import { Problem } from "./problem"
import { STALE } from "./stale"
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

/** The ids of the two parts of a view that the links at the start of the page move the focus to. */
const TABLE_ID = "view-table"
const COLUMNS_ID = "view-columns"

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
 * Asks for the result of a view again after a text of the storage of the browser changes
 * that the result depends on. The view asks one time for one text, also if the answer
 * does not fit the text.
 *
 * @param fits Whether the result on the page is the result for the text.
 */
function useAskAgain(fits: boolean, text: string | null, ask: () => void): void {
  const asked = useRef<{ text: string | null } | null>(null)
  useEffect(() => {
    if (fits) {
      asked.current = null
      return
    }
    if (asked.current?.text === text) return
    asked.current = { text }
    ask()
  }, [fits, text, ask])
}

/**
 * The result of a view: the Conditions pane, the table with its counts and with the
 * selected rows, and the Columns pane.
 *
 * The columns of the table are in the storage of the browser, and the table has the
 * columns of its request. After the columns in the storage change, in this tab or in
 * another tab, the view asks for the result again. The view also asks again after the
 * selected patients change in another tab, while the result has only the samples of the
 * selected patients, and after a change of the selected rows that makes the number of the
 * selected rows without a match unknown (`useSelection`).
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
 * @param selectedText The text of the storage with the selected rows of the view whose ids the request of the result had.
 */
function Result({ data, result, state, patientsText, selectedText }: { data: Ready, result: ViewResult, state: UrlState, patientsText: string | null, selectedText: string | null }) {
  const { view, config, metaFields } = data
  const navigate = useNavigate()
  const { revalidate } = useRevalidator()
  const stored = useStoredText(COLUMNS_KEY[view])
  const chosen = useMemo(() => chosenColumns(config, metaFields, view, parseColumns(stored)), [config, metaFields, view, stored])
  const [refused, setRefused] = useState(false)

  useAskAgain(sameColumns(result.columns, chosen), stored, () => {
    const href = hrefAfterColumns(view, state, chosen)
    if (href === null) void revalidate()
    // The change of the columns is not a step of the history, so the change of the sort order is not a step either.
    else void navigate(href, { replace: true })
  })

  const choose = (columns: readonly Column[]): void => {
    setRefused(!writeColumns(browserTexts, view, tokensOf(config, view, columns)))
  }

  const patients = useStoredSelection("patients")
  // The condition of the result, and not of the URL that the app moves to: the request for that URL has the ids of the storage.
  const onlySelectedPatients = view === "samples" && data.state.selectedPatients
  useAskAgain(!onlySelectedPatients || patients.text === patientsText, patients.text, () => {
    void revalidate()
  })

  const selection = useSelection(view, (signal) => {
    const selectedPatients = view === "samples" && state.selectedPatients ? [...patients.ids] : []
    return requestMatchingIds(matchingIdsHref(view, state), { selectedPatients }, signal)
  }, { of: result, text: selectedText, count: result.selectedNotMatching })
  useAskAgain(selection.counted, selection.text, () => {
    void revalidate()
  })

  const matching = view === "patients" ? result.counts.patients : result.counts.samples
  // The export button whose last request got no file, or `null`. The view tells the problem next to that button.
  const [exportFailed, setExportFailed] = useState<TsvRows | null>(null)
  useEffect(() => onTsvProblem((failedView, rows) => {
    if (failedView === view) setExportFailed(rows)
  }), [view])
  // The button of the selected rows leaves the view with the last selected row, and its problem leaves with the button.
  if (exportFailed === "selected" && selection.ids.size === 0) setExportFailed(null)
  const exportOf = (rows: TsvRows): ReactNode => {
    return (
      <ExportTsv
        view={view}
        rows={rows}
        href={tsvHref(view, state)}
        body={() => storedTsvBody(view, rows, state.selectedPatients, new Date())}
        closed={chosen.length === 0 ? NO_COLUMN_TEXT : rows === "matching" && matching === 0 ? noRowText(view) : false}
        onPress={() => {
          setExportFailed(null)
        }}
        // The button of the selected rows is next to the number of selected rows with its unit, so its text has no unit.
        label={rows === "selected" ? exportText(view, rows, selection.ids.size) : undefined}
      >
        {rows === "selected"
          ? exportSelectedText(selection.ids.size)
          : (
              // One element has the text, because a button puts a space between its parts. The number belongs to the result before a change of the conditions while the view waits for the next result.
              <span>
                {"Export TSV "}
                <span className={STALE}>{`(${formatCount(matching)} matching ${UNITS[view][matching === 1 ? 0 : 1]})`}</span>
              </span>
            )}
      </ExportTsv>
    )
  }

  return (
    <div className="grid h-full grid-cols-[20rem_minmax(0,1fr)_16rem] grid-rows-[minmax(0,1fr)] items-start gap-3">
      <ConditionsPane view={view} config={config} state={state} counts={result.counts} valueCounts={result.valueCounts} selectedPatients={patients.ids.size} samplesOfSelectedPatients={result.samplesOfSelectedPatients} today={localDate(new Date())} exportMatching={exportOf("matching")} exportProblem={exportFailed === "matching" ? <Problem>{EXPORT_PROBLEM_TEXT}</Problem> : null} />
      {/* The part can be higher than its place in a low window, and the view then scrolls. Without this, the lines above and below the table use the whole height of a low window, and the table has no height. */}
      <section id={TABLE_ID} tabIndex={-1} aria-label={view === "patients" ? "Table of patients" : "Table of samples"} className="flex max-h-[max(100%,36rem)] flex-col rounded-lg border border-gray-200 bg-white focus-visible:-outline-offset-2">
        <SelectionBar
          view={view}
          count={selection.ids.size}
          notMatching={selection.notMatching}
          matching={matching}
          selectingAll={selection.selectingAll}
          canUndo={selection.canUndo}
          problem={selection.problem}
          samplesHref={view === "patients" ? hrefOf("samples", withSelectedPatients(state, true)) : null}
          exportSelected={exportOf("selected")}
          exportProblem={exportFailed === "selected" ? EXPORT_PROBLEM_TEXT : null}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          onUndo={selection.undo}
        />
        <TableTools view={view} config={config} state={state} columns={result.columns} page={result.page} lastPage={result.lastPage} total={matching} />
        <DataTable config={config} state={state} result={result} rowsOf={hrefOf(view, data.state)} selection={selection} noSelectedPatient={view === "samples" && state.selectedPatients && patients.ids.size === 0} />
        <TableFoot view={view} state={state} page={result.page} lastPage={result.lastPage} total={matching} />
      </section>
      <ColumnsPane id={COLUMNS_ID} view={view} config={config} metaFields={metaFields} chosen={chosen} refused={refused} onChoose={choose} />
    </div>
  )
}

function Content({ data, state, ...texts }: { data: ViewData, state: UrlState | null, patientsText: string | null, selectedText: string | null }) {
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
          <ul className="list-disc pl-5">
            {data.problems.map((problem, index) => <li key={index}>{problem}</li>)}
          </ul>
          <p>The view shows no result, because the URL asks for another result than the data can give.</p>
          <p><ButtonLink to={`/${data.view}`}>Open the view without conditions</ButtonLink></p>
        </Notice>
      )
    case "ready":
      return <Result data={data} result={data.result} state={state ?? data.state} {...texts} />
  }
}

/**
 * A button at the start of the page that moves the focus of the keyboard to a part of
 * the view. A person sees the button only while the button has the focus.
 *
 * The Conditions pane and the table have many controls. Without the buttons, a person
 * who uses the keyboard passes each of these controls to reach the table or the Columns
 * pane.
 *
 * @param to The id of the part.
 */
function SkipButton({ to, children }: { to: string, children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        document.getElementById(to)?.focus()
      }}
      className="absolute top-2 left-2 z-50 -translate-y-16 cursor-pointer rounded-md border border-view bg-white px-3 py-1.5 text-fs-small font-medium text-view shadow-lg focus-visible:translate-y-0"
    >
      {children}
    </button>
  )
}

/**
 * The frame of a view, in the colors of the view: the bar at the top, and the content.
 *
 * The frame has the height of the window, and the bar stays at the top. A content that
 * is higher than its place scrolls below the bar.
 *
 * @param failed Whether the view failed, and shows no result.
 * @param skips Whether the frame starts with the buttons that move the focus to the table and to the Columns pane. Only a view with a result has these two parts.
 */
function Frame({ view, hrefs, busy, failed = false, skips = false, children }: { view: View, hrefs: Record<View, string>, busy: boolean, failed?: boolean, skips?: boolean, children: ReactNode }) {
  return (
    <div data-view={view} className="relative flex h-dvh flex-col bg-gray-100 text-fs-body text-gray-800">
      {skips && (
        <>
          <SkipButton to={TABLE_ID}>Skip to the table</SkipButton>
          <SkipButton to={COLUMNS_ID}>Skip to the Columns pane</SkipButton>
        </>
      )}
      <TopBar view={view} hrefs={hrefs} failed={failed} />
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
 * @param selectedText The text of the storage with the selected rows of the view whose ids the request had.
 */
export function ViewScreen({ data, patientsText, selectedText }: { data: ViewData, patientsText: string | null, selectedText: string | null }) {
  const navigation = useNavigation()
  const revalidator = useRevalidator()
  const state = data.status === "ready" ? linkState(data, navigation.location) : null
  // Without a state, the links have no conditions.
  const hrefs = state !== null
    ? { patients: hrefOf("patients", state), samples: hrefOf("samples", state) }
    : { patients: "/patients", samples: "/samples" }
  return (
    <Frame view={data.view} hrefs={hrefs} busy={navigation.state === "loading" || revalidator.state === "loading"} skips={data.status === "ready"}>
      <Content data={data} state={state} patientsText={patientsText} selectedText={selectedText} />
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
 * The first button asks for the result again, because most failures end without a change
 * of the view, for example a web server that starts again.
 *
 * A person cannot correct the columns in the storage of the browser, and the same request
 * fails again if the columns are the reason for the failure, so the view also offers the
 * default columns. A URL that is too long for the web server is not such a reason: the
 * columns are in the body of the request. The view then offers the step back to the page
 * before, which has a shorter URL.
 *
 * @param error The failure of the request.
 */
export function ViewFailed({ view, error }: { view: View, error: unknown }) {
  const { search } = useLocation()
  const navigate = useNavigate()
  const { revalidate, state } = useRevalidator()
  const longUrl = error instanceof ResponseError && error.status === 431
  return (
    <Frame view={view} hrefs={{ patients: `/patients${search}`, samples: `/samples${search}` }} busy={state === "loading"} failed>
      <Notice title="The view failed to load.">
        {longUrl
          ? (
              <>
                <p>The conditions have too many values, so the URL is too long for the web server. Go back, and select fewer values.</p>
                <p>
                  <Button
                    icon="undo"
                    onPress={() => {
                      void navigate(-1)
                    }}
                  >
                    Go back
                  </Button>
                </p>
              </>
            )
          : (
              <>
                <p>Try again. If the view fails again, then reset the columns of this view.</p>
                <p className="flex flex-wrap gap-2">
                  <Button
                    look="fill"
                    icon="rotate-ccw"
                    busy={state === "loading"}
                    onPress={() => {
                      void revalidate()
                    }}
                  >
                    Try again
                  </Button>
                  <Button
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
