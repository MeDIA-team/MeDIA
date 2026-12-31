import { useEffect, useRef, useState, type ReactNode } from "react"

import { VIEWS, type View } from "~/search/conditions"
import { TSV_FIELD, reportTsvProblem, tsvFrameName, type TsvBody, type TsvRows } from "~/search/tsv-request"

import { Button } from "./button"
import { formatCount } from "./counts"
import { UNITS } from "./labels"

/** The text of a button that exports rows of a view, for example `Export TSV (5 selected patients)`. */
export function exportText(view: View, rows: TsvRows, count: number): string {
  return `Export TSV (${formatCount(count)} ${rows} ${UNITS[view][count === 1 ? 0 : 1]})`
}

/** The text on the button that exports the selected rows, next to the number of selected rows with its unit, for example `Export TSV (5 selected)`. */
export function exportSelectedText(count: number): string {
  return `Export TSV (${formatCount(count)} selected)`
}

/** The text that a view shows after the web server answered a request for a TSV export with something other than a file. */
export const EXPORT_PROBLEM_TEXT = "The web server did not create the TSV file. Reload the page, and export again."

/** The text that tells why a person cannot press a button that exports rows of a table without a column. */
export const NO_COLUMN_TEXT = "The table has no column for a TSV file. Choose a column in the Columns pane."

/** The text that tells why a person cannot press the button that exports all matching rows of a view without a matching row. */
export function noRowText(view: View): string {
  return `No ${UNITS[view][0]} matches the conditions, so a TSV file would have no row.`
}

/** The time that a button shows the turning mark after a press, in milliseconds. */
const STARTED_MS = 1500

/**
 * A button that asks the web server for a TSV export.
 *
 * The button submits a form, and the browser saves the response as a file. Therefore,
 * the browser writes each part of the export to the file when the part arrives, and an
 * export of every row does not have to fit in the memory of the page. A request of a
 * script gets the whole response in the memory of the page before the script can save a file.
 *
 * The response goes to the frame of the button in `ExportFrame`, so that a response that
 * is not a file does not replace the page.
 *
 * After a press, the button shows a turning mark for a moment. The browser saves the
 * file without a change of the page, so without the mark a person does not know that the
 * press worked.
 *
 * @param view The view of the button.
 * @param rows The rows that the button exports.
 * @param href The address of the export of the view.
 * @param body Returns the body of the request. The button calls the function at a press, so the body has the state of the browser at that time, and the page does not keep the ids of the selected rows as a text.
 * @param closed The reason why a person cannot press the button, or `false`. A table without a column gives a file with empty lines, and a view without a matching row gives a file without a row.
 * @param onPress Runs at a press, before the browser sends the request.
 * @param label A longer name of the button for a reader who does not see the page, for a button whose text does not have the unit of its rows.
 */
export function ExportTsv({ view, rows, href, body, closed, onPress, label, children }: {
  view: View
  rows: TsvRows
  href: string
  body: () => TsvBody
  closed: string | false
  onPress: () => void
  label?: string
  children: ReactNode
}) {
  const field = useRef<HTMLInputElement>(null)
  const [started, setStarted] = useState(false)
  useEffect(() => {
    if (!started) return
    const timer = setTimeout(() => {
      setStarted(false)
    }, STARTED_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [started])
  // The browser reads the fields of the form after this function returns.
  const fill = (): void => {
    const input = field.current
    if (input === null) return
    input.value = JSON.stringify(body())
    onPress()
    setStarted(true)
    // The body can have the ids of many rows, so the form does not keep the text after the request.
    setTimeout(() => {
      input.value = ""
    }, 0)
  }
  return (
    <form method="post" action={href} target={tsvFrameName(view, rows)} onSubmit={fill} className="flex flex-none">
      <input ref={field} type="hidden" name={TSV_FIELD} />
      <Button type="submit" icon="download" label={label} disabled={closed} busy={started} reasonAt={label === undefined ? "left" : "right"}>{children}</Button>
    </form>
  )
}

/**
 * Whether the frame shows a response of the web server. A response with a file does not
 * change the frame, so the frame is empty after each export that the browser saves.
 */
function showsResponse(frame: HTMLIFrameElement): boolean {
  try {
    return frame.contentWindow?.location.href !== "about:blank"
  } catch {
    // The page cannot read a page of the browser itself, which the browser shows for a web server that does not answer.
    return true
  }
}

/**
 * The frames that receive the responses to the requests for a TSV export, one frame for
 * each export button. A person does not see the frames.
 *
 * The frames are a part of every page of the app, and not of a view. A frame of a view
 * leaves the page when a person moves to the other view, and the browser then ends a
 * request that has no response yet.
 *
 * After a frame shows a response, a new empty frame takes the place of the frame. Each page
 * of a frame after the first page is a step of the history of the browser. The step back
 * then goes back only in the frame, and the browser sends the request for the export again.
 */
export function ExportFrame() {
  // The number of responses that each frame showed.
  const [responses, setResponses] = useState<Readonly<Record<string, number>>>({})
  return VIEWS.flatMap((view) => (["matching", "selected"] as const).map((rows) => {
    const name = tsvFrameName(view, rows)
    return (
      <iframe
        key={`${name} ${String(responses[name] ?? 0)}`}
        name={name}
        title="TSV export"
        hidden
        onLoad={(event) => {
          if (!showsResponse(event.currentTarget)) return
          setResponses((now) => ({ ...now, [name]: (now[name] ?? 0) + 1 }))
          reportTsvProblem(view, rows)
        }}
      />
    )
  }))
}
