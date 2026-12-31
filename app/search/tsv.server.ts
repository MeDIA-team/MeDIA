import type { Config } from "../data-files/config"
import type { Database } from "../database/open.server"

import type { Column, Conditions, Sort, View } from "./conditions"
import { tableColumn } from "./matched.server"
import { createParameters, type Parameters } from "./parameters.server"
import { ROW_ID, availability, metaColumns, shownRows } from "./rows.server"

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
 * A tab character in a cell would start another column, and a line feed or a carriage
 * return would start another row. Therefore, each of the three characters becomes one
 * space. Quotation marks around the cell are not enough, because a program that only
 * splits the file at tab characters and line feeds does not read quotation marks.
 */
const NOT_IN_A_CELL = ["\t", "\n", "\r"] as const

/**
 * The characters that start a formula in a spreadsheet program, with their full-width
 * forms, as the content of a character class of a regular expression.
 */
const FORMULA_STARTS = "=+\\-@\uFF1D\uFF0B\uFF0D\uFF20"

/**
 * A text that a spreadsheet program can read as a formula. The two patterns are the same
 * rule, one for JavaScript and one for DuckDB, and must match the same white space
 * before the first character. `\s` of DuckDB matches only a part of the white space
 * that `\s` of JavaScript matches. The character U+0000 is not white space, but a
 * spreadsheet program can remove the character before the program reads the cell.
 */
const FORMULA_IN_JS = new RegExp(`^[\\s\\0]*[${FORMULA_STARTS}]`)
const FORMULA_IN_SQL = `^[\\s\\x00\\x0B\\p{Z}\\x{FEFF}]*[${FORMULA_STARTS}]`

/**
 * One number, or numbers that are joined as the values of a cell. Such a text stays as
 * it is, also if the text starts with `-` or `+`: the text cannot call a function or
 * refer to a cell, and a program that reads the file must get the number.
 */
const NUMBER = "[+\\-]?([0-9]+(\\.[0-9]+)?|\\.[0-9]+)([eE][+\\-]?[0-9]+)?"
const NUMBERS = `^${NUMBER}(, ${NUMBER})*$`
const NUMBERS_IN_JS = new RegExp(NUMBERS)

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

/** The text of a name in the first line, with the same rules as `cellTexts`. */
function nameText(name: string): string {
  const oneLine = NOT_IN_A_CELL.reduce((replaced, character) => replaced.replaceAll(character, " "), name)
  const shown = FORMULA_IN_JS.test(oneLine) && !NUMBERS_IN_JS.test(oneLine) ? `'${oneLine}` : oneLine
  return shown.includes("\"") ? `"${shown.replaceAll("\"", "\"\"")}"` : shown
}

/** The first line of the export: the names of the columns. */
function firstLine(columns: readonly Column[]): string {
  return columns.map((column) => nameText(columnName(column))).join("\t") + "\n"
}

/**
 * The text of a query that returns the texts of the cells of a line, from a list of the
 * values of the cells as texts. The rules apply in this order:
 *
 * 1. Each character of `NOT_IN_A_CELL` becomes one space.
 * 2. A text that a spreadsheet program can read as a formula gets `'` at the start, so
 *    that the program does not run the text.
 * 3. A text with a quotation mark is put in quotation marks, with each quotation mark
 *    two times. Without this rule, many programs read a quotation mark as the start of a
 *    cell with more than one line, and rows disappear.
 *
 * The rules apply to the list and not to each column, so that the text of the query does
 * not repeat the rules for each column.
 */
function cellTexts(values: string): string {
  const rules = [
    NOT_IN_A_CELL.reduce((replaced, character) => `replace(${replaced}, chr(${character.charCodeAt(0)}), ' ')`, "c"),
    `CASE WHEN regexp_matches(c, '${FORMULA_IN_SQL}') AND NOT regexp_matches(c, '${NUMBERS}') THEN '''' || c ELSE c END`,
    `CASE WHEN contains(c, '"') THEN '"' || replace(c, '"', '""') || '"' ELSE c END`,
  ]
  return rules.reduce((list, rule) => `list_transform(${list}, lambda c: ${rule})`, values)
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
  const cells = columns.map((column, index) => {
    switch (column.kind) {
      case "field": {
        const { name, list } = tableColumn(config, view, column.field)
        // The values of a cell are in ascending order in the table, each different value one time.
        return `coalesce(${list ? `array_to_string(r.${name}, ', ')` : `CAST(r.${name} AS VARCHAR)`}, '')`
      }
      case "availability":
        return `CASE WHEN ${availability(config, column.dataType, "r", parameters)} THEN 'true' ELSE 'false' END`
      case "meta":
        return `coalesce(m.cells[${index}], '')`
    }
  })
  // `cells` of a row has the cell of each column of a meta field that has a value, by the index of the column.
  const join = columns.some((column) => column.kind === "meta")
    ? `
    LEFT JOIN (
      SELECT id, map_from_entries(list({ 'k': i, 'v': cell })) AS cells FROM (
        SELECT x.${id} AS id, w.i, string_agg(DISTINCT x.value, ', ' ORDER BY x.value) AS cell
        FROM meta x JOIN (${metaColumns(columns, parameters)}) w ON w.data_type = x.data_type AND w.key = x.key
        GROUP BY x.${id}, w.i
      ) GROUP BY id
    ) m ON m.id = r.${id}`
    : ""
  // No cell is NULL: `array_to_string` would leave out a cell that is NULL, and the cells after the cell would move to the left.
  const line = cells.length === 0 ? "''" : `array_to_string(${cellTexts(`[${cells.join(", ")}]`)}, chr(9))`
  return `
    ${shown.with}
    SELECT ${line} AS line
    FROM shown r${join}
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
