import type { Config } from "../data-files/config"
import type { Database } from "../database/open.server"

import type { Column, Conditions, Sort, View } from "./conditions"
import { tableColumn } from "./matched.server"
import { createParameters, type Parameters } from "./parameters.server"
import { ROW_ID, availability, shownRows } from "./rows.server"

/** The rows and the columns of one TSV export. */
export interface TsvRequest {
  view: View
  conditions: Conditions
  /**
   * `null` for the export of all rows that match the conditions. With ids, the export
   * has only the selected rows, also the selected rows that do not match the conditions:
   * patient ids for the Patients view, and sample ids for the Samples view.
   */
  selected: readonly string[] | null
  columns: readonly Column[]
  /** `null` for the default order of the view. */
  sort: Sort | null
}

/**
 * The byte order mark. A spreadsheet program reads a file that starts with the byte
 * order mark as UTF-8. Without the byte order mark, some spreadsheet programs read the
 * file in the encoding of the operating system, and text that is not ASCII is wrong.
 */
const BYTE_ORDER_MARK = "\uFEFF"

/**
 * TSV has no way to quote a cell. A tab character in a cell would start another column,
 * and a line feed or a carriage return would start another row. Therefore, each of the
 * three characters becomes one space, in the first line and in every other line.
 */
const NOT_IN_A_CELL = ["\t", "\n", "\r"] as const

/** The name of a column in the first line. */
function columnName(column: Column): string {
  switch (column.kind) {
    case "field":
      return column.field
    case "availability":
      return column.dataType
    case "meta":
      return `${column.dataType}: ${column.key}`
  }
}

/** The first line of the export: the names of the columns. */
function firstLine(columns: readonly Column[]): string {
  return columns.map((column) => NOT_IN_A_CELL.reduce((name, character) => name.replaceAll(character, " "), columnName(column))).join("\t") + "\n"
}

/** The text of a query that returns a text without the characters that a cell cannot have. */
function cellText(text: string): string {
  return NOT_IN_A_CELL.reduce((replaced, character) => `replace(${replaced}, chr(${character.charCodeAt(0)}), ' ')`, text)
}

/**
 * The text of a query that returns the lines of the export after the first line, one
 * text `line` for each row, without the line feed at the end.
 *
 * DuckDB creates the text of a line. A query that returns each value of each cell is
 * several times slower, because the web server then converts every value of every row.
 */
function linesQuery(config: Config, request: TsvRequest, parameters: Parameters): string {
  const { view, columns } = request
  const shown = shownRows(config, { ...request, page: null }, parameters)
  const id = ROW_ID[view]
  const joins: string[] = []
  const cells = columns.map((column, index) => {
    switch (column.kind) {
      case "field": {
        const { name, list } = tableColumn(config, view, column.field)
        // The values of a cell are in ascending order in the table, each different value one time.
        return list ? `array_to_string(r.${name}, ', ')` : `r.${name}`
      }
      case "availability":
        return `CASE WHEN ${availability(config, column.dataType, "r", parameters)} THEN 'true' ELSE 'false' END`
      case "meta":
        joins.push(`
          LEFT JOIN (
            SELECT x.${id} AS id, string_agg(DISTINCT x.value, ', ' ORDER BY x.value) AS cell FROM meta x
            WHERE x.data_type = ${parameters.text(column.dataType)} AND x.key = ${parameters.text(column.key)}
            GROUP BY x.${id}
          ) m${index} ON m${index}.id = r.${id}`)
        return `coalesce(m${index}.cell, '')`
    }
  })
  // No cell is NULL: `concat_ws` would leave out a cell that is NULL, and the cells after the cell would move to the left.
  const line = cells.length === 0 ? "''" : `concat_ws(chr(9), ${cells.map(cellText).join(", ")})`
  return `
    ${shown.with}
    SELECT ${line} AS line
    FROM shown r${joins.join("")}
    ORDER BY ${shown.order}`
}

/**
 * The TSV export of a view, in parts. The parts together are the text of the file, and
 * each part ends at the end of a line.
 *
 * The function reads the lines from the database file in parts, and only when the
 * caller asks for the next part. Therefore, an export of every row does not have to fit
 * in the memory of the web server. If the caller stops before the last part, then the
 * function stops the query.
 *
 * The function throws for a request that the config file does not allow, before the
 * function returns. The first part comes after the query starts, so the caller gets a
 * failure of the query before the caller gets a line.
 */
export function tsv(database: Database, request: TsvRequest): AsyncGenerator<string, void, void> {
  const parameters = createParameters()
  const sql = linesQuery(database.config, request, parameters)
  const first = BYTE_ORDER_MARK + firstLine(request.columns)
  return (async function* () {
    let before = first
    for await (const rows of parameters.stream(database, sql)) {
      yield before + rows.map((row) => `${row.line as string}\n`).join("")
      before = ""
    }
    // An export without a row has only the first line.
    if (before !== "") yield before
  })()
}
