import { useRef, type ReactNode } from "react"

import type { View } from "~/search/conditions"
import { TSV_FIELD, TSV_FRAME, reportTsvProblem, type TsvBody, type TsvRows } from "~/search/tsv-request"

import { Button } from "./button"
import { formatCount } from "./counts"

const UNITS = { patients: ["patient", "patients"], samples: ["sample", "samples"] } as const satisfies Record<View, readonly [string, string]>

/** The text of a button that exports rows of a view, for example `Export TSV (5 selected patients)`. */
export function exportText(view: View, rows: TsvRows, count: number): string {
  return `Export TSV (${formatCount(count)} ${rows} ${UNITS[view][count === 1 ? 0 : 1]})`
}

/** The text that a view shows after the web server answered a request for a TSV export with something other than a file. */
export const EXPORT_PROBLEM_TEXT = "The web server did not create the TSV file. Open the page again."

/** The text that tells why a person cannot press a button that exports rows. */
export const NO_COLUMN_TEXT = "The table has no column for a TSV file. Choose a column in the Columns pane."

/**
 * A button that asks the web server for a TSV export.
 *
 * The button submits a form, and the browser saves the response as a file. Therefore,
 * the browser writes each part of the export to the file when the part arrives, and an
 * export of every row does not have to fit in the memory of the page. A request of a
 * script gets the whole response in the memory of the page before the script can save a file.
 *
 * The response goes to the frame of `ExportFrame`, so that a response that is not a file
 * does not replace the page.
 *
 * @param href The address of the export of the view.
 * @param body Returns the body of the request. The button calls the function at a press, so the body has the state of the browser at that time, and the page does not keep the ids of the selected rows as a text.
 * @param noColumn Whether the table has no column that a TSV file can have. A person cannot press the button then, because each line of the file would be empty, and the button tells why.
 * @param onPress Runs at a press, before the browser sends the request.
 * @param label A longer name of the button for a reader who does not see the page, for a button with a short text next to the number of its rows.
 */
export function ExportTsv({ href, body, noColumn, onPress, label, children }: {
  href: string
  body: () => TsvBody
  noColumn: boolean
  onPress: () => void
  label?: string
  children: ReactNode
}) {
  const field = useRef<HTMLInputElement>(null)
  // The browser reads the fields of the form after this function returns.
  const fill = (): void => {
    const input = field.current
    if (input === null) return
    input.value = JSON.stringify(body())
    onPress()
    // The body can have the ids of many rows, so the form does not keep the text after the request.
    setTimeout(() => {
      input.value = ""
    }, 0)
  }
  return (
    <form method="post" action={href} target={TSV_FRAME} onSubmit={fill} className="flex flex-none">
      <input ref={field} type="hidden" name={TSV_FIELD} />
      <Button type="submit" icon="download" label={label} disabled={noColumn ? NO_COLUMN_TEXT : false} reasonAt={label === undefined ? "left" : "right"}>{children}</Button>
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
 * The frame that receives the response to each request for a TSV export. A person does
 * not see the frame.
 *
 * The frame is a part of every page of the app, and not of a view. A frame of a view
 * leaves the page when a person moves to the other view, and the browser then ends a
 * request that has no response yet.
 */
export function ExportFrame() {
  return (
    <iframe
      name={TSV_FRAME}
      title="TSV export"
      hidden
      onLoad={(event) => {
        if (showsResponse(event.currentTarget)) reportTsvProblem()
      }}
    />
  )
}
