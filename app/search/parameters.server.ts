import { BIGINT, LIST, VARCHAR, listValue, type DuckDBType, type DuckDBValue } from "@duckdb/node-api"

import type { Database, Row } from "../database/open.server"

/**
 * The values of one query.
 *
 * A value of a request is never a part of the text of a query. Each function stores a
 * value, and returns the placeholder that the text of the query has in place of the value.
 */
export interface Parameters {
  /**
   * A text. For a text that is not valid Unicode text, the function returns `NULL`:
   * the database has no such text, and a comparison with `NULL` is never true.
   */
  text: (value: string) => string
  /** A list of texts, without the texts that are not valid Unicode text. */
  texts: (values: readonly string[]) => string
  integer: (value: number) => string
  /** A number of rows or of values: an integer from 0. */
  count: (value: number) => string
  /** Runs the query with the stored values. */
  run: (database: Database, sql: string) => Promise<Row[]>
}

export function createParameters(): Parameters {
  const values: Record<string, DuckDBValue> = {}
  const types: Record<string, DuckDBType> = {}
  const add = (value: DuckDBValue, type: DuckDBType): string => {
    const name = `p${Object.keys(values).length}`
    values[name] = value
    types[name] = type
    return `$${name}`
  }
  const integer = (value: number): string => {
    if (!Number.isSafeInteger(value)) throw new Error(`${value} is not an integer.`)
    return add(BigInt(value), BIGINT)
  }
  return {
    text: (value) => (value.isWellFormed() ? add(value, VARCHAR) : "CAST(NULL AS VARCHAR)"),
    texts: (list) => add(listValue(list.filter((value) => value.isWellFormed())), LIST(VARCHAR)),
    integer,
    count: (value) => {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${value} is not an integer from 0.`)
      return integer(value)
    },
    run: (database, sql) => {
      // DuckDB rejects a value that the text of the query does not use.
      const used = new Set([...sql.matchAll(/\$(p\d+)/g)].map((match) => match[1] ?? ""))
      const only = <T>(all: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([name]) => used.has(name)))
      return database.query(sql, only(values), only(types))
    },
  }
}
