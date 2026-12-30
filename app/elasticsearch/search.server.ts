/** A failure of the export that the command reports as one sentence. */
export class ExportError extends Error {
  override name = "ExportError"
}

/** How long Elasticsearch keeps a search context after a request. One page needs much less time. */
const KEEP = "1m"

/**
 * The address of Elasticsearch without a slash at the end, from the Elasticsearch URL of the command.
 *
 * The command sends no credentials, so a URL with a user name or a password is an error
 * and not a URL that the command reads without the credentials.
 */
export function baseAddress(text: string): string {
  if (!URL.canParse(text)) throw new ExportError(`"${text}" is not a URL.`)
  const url = new URL(text)
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new ExportError(`The Elasticsearch URL "${text}" does not start with http:// or https://.`)
  if (url.username !== "" || url.password !== "") {
    throw new ExportError("The Elasticsearch URL has a user name or a password. The command reads only an Elasticsearch that answers without authentication.")
  }
  if (url.search !== "" || url.hash !== "") throw new ExportError(`The Elasticsearch URL "${text}" has a query or a fragment.`)
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`
}

/** One page of a search: the number of documents of the index, and the `_source` of each document of the page. */
export interface Page {
  total: number
  sources: Record<string, unknown>[]
}

/**
 * The only document of the `config` index.
 *
 * A deployment stores the config one time, so another number of documents means that
 * the command cannot tell which config belongs to the data entries.
 */
export async function configDocument(base: string): Promise<Record<string, unknown>> {
  const address = `${base}/config/_search`
  const page = pageOf(await request("POST", address, { size: 1, track_total_hits: true }), address)
  const [source] = page.sources
  if (page.total !== 1 || source === undefined) {
    throw new ExportError(`The config index of ${base} has ${page.total} documents. The command needs a config index with one document.`)
  }
  return source
}

/**
 * Every document of an index, page by page, in the order of the index.
 *
 * The first page always arrives, also for an index without a document, so the caller
 * always gets the number of documents. The function keeps one page in memory.
 *
 * The scroll requests read one state of the index, so a document that a client stores
 * during the export does not move the other documents between the pages. The function
 * clears the search context when the caller stops, because Elasticsearch keeps the
 * state of the index for each open search context.
 */
export async function* documents(base: string, index: string, pageSize: number): AsyncGenerator<Page> {
  const first = `${base}/${encodeURIComponent(index)}/_search?scroll=${KEEP}`
  const scroll = `${base}/_search/scroll`
  // Without `track_total_hits`, Elasticsearch counts only the first 10,000 documents.
  let response = await request("POST", first, { size: pageSize, sort: ["_doc"], track_total_hits: true })
  let scrollId = scrollIdOf(response)
  try {
    let page = pageOf(response, first)
    if (scrollId === undefined) throw unexpected(first)
    for (;;) {
      yield page
      if (page.sources.length === 0) return
      response = await request("POST", scroll, { scroll: KEEP, scroll_id: scrollId })
      // Elasticsearch can give a new id with each page, and the next request needs the most recent id.
      scrollId = scrollIdOf(response) ?? scrollId
      page = pageOf(response, scroll)
    }
  } finally {
    // The export has its result already, so a failure of this request changes nothing.
    if (scrollId !== undefined) await request("DELETE", scroll, { scroll_id: scrollId }).catch(() => undefined)
  }
}

async function request(method: string, address: string, body: unknown): Promise<unknown> {
  let response: Response
  let text: string
  try {
    // Elasticsearch refuses a body without this `Content-Type`.
    response = await fetch(address, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    text = await response.text()
  } catch (error) {
    throw new ExportError(`The command cannot read ${address} (${causeOf(error)}).`)
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    if (response.ok) throw new ExportError(`The response of ${address} is not JSON.`)
  }
  if (!response.ok) {
    // A reason of Elasticsearch can end with a period.
    const reason = reasonOf(value)
    throw new ExportError(`Elasticsearch answered the status ${response.status} to ${method} ${address}${reason}${reason.endsWith(".") ? "" : "."}`)
  }
  return value
}

/** The reason of a failed `fetch`. `fetch` puts the error of the connection into `cause`. */
function causeOf(error: unknown): string {
  const cause: unknown = error instanceof Error && error.cause !== undefined ? error.cause : error
  if (cause instanceof Error && "code" in cause && typeof cause.code === "string") return cause.code
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * The type and the reason of an error response of Elasticsearch, for the end of a sentence.
 *
 * For a search that failed on every shard, the error itself says only "all shards failed",
 * and the first item of `root_cause` has the reason of the shards.
 */
function reasonOf(value: unknown): string {
  if (!isRecord(value)) return ""
  if (typeof value.error === "string") return `: ${value.error}`
  if (!isRecord(value.error)) return ""
  const causes = value.error.root_cause
  const first: unknown = Array.isArray(causes) ? causes[0] : undefined
  const { type, reason } = isRecord(first) ? first : value.error
  return typeof type === "string" && typeof reason === "string" ? `: ${type}, ${reason}` : ""
}

/** Whether the value is a JSON object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function unexpected(address: string): ExportError {
  return new ExportError(`The response of ${address} does not have the form of a search response of Elasticsearch.`)
}

function scrollIdOf(value: unknown): string | undefined {
  return isRecord(value) && typeof value._scroll_id === "string" ? value._scroll_id : undefined
}

/**
 * Reads a search response. A response that says that a part of the index is missing is
 * an error, because the export would lose data entries without a sign.
 */
function pageOf(value: unknown, address: string): Page {
  if (!isRecord(value) || !isRecord(value._shards) || !isRecord(value.hits) || !isRecord(value.hits.total) || !Array.isArray(value.hits.hits)) throw unexpected(address)
  if (value.timed_out !== false) throw new ExportError(`The search of ${address} timed out, so the response does not have every document.`)
  if (value._shards.failed !== 0) throw new ExportError(`The search of ${address} failed on ${String(value._shards.failed)} of ${String(value._shards.total)} shards, so the response does not have every document.`)
  const { value: total, relation } = value.hits.total
  if (typeof total !== "number" || !Number.isSafeInteger(total) || relation !== "eq") throw unexpected(address)
  const sources = value.hits.hits.map((hit: unknown) => {
    if (!isRecord(hit) || !isRecord(hit._source)) throw unexpected(address)
    return hit._source
  })
  return { total, sources }
}
