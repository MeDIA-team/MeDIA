import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"

/** A request that the HTTP server received. */
export interface ReceivedRequest {
  method: string
  /** The path with the query. */
  path: string
  contentType: string | undefined
  /** The parsed body. A request without a body has `undefined`. */
  body: unknown
}

export interface Answer {
  status: number
  body: string
}

/**
 * Changes the answer to a request. The function gets the answer of Elasticsearch, and
 * returns the answer that the HTTP server sends. For `"cut"`, the HTTP server closes the
 * connection in the middle of the body.
 */
export type Change = (request: ReceivedRequest, answer: Answer) => Answer | "cut"

/**
 * An HTTP server of a test in place of Elasticsearch. The HTTP server answers the search
 * requests and the scroll requests in the form of the responses of Elasticsearch 7.13.1.
 */
export interface TestElasticsearch {
  /** The Elasticsearch URL for the command. */
  url: string
  /** The documents of each index, in the order of the index. A document is the JSON text that a client stored. */
  indices: Map<string, string[]>
  /** The requests that the HTTP server received, in order. */
  requests: ReceivedRequest[]
  /** The number of search contexts that no client cleared. */
  openContexts: () => number
  /** Removes the search contexts, as Elasticsearch does after the time that a client asked for. */
  expireContexts: () => void
  /** A test sets the function to change the answers. */
  change: Change | undefined
  close: () => Promise<void>
}

/**
 * The limit of Elasticsearch for the size of a page, for an index with the default
 * settings (`index.max_result_window`). A deployment can have a `data` index with a
 * higher limit.
 */
const MAX_RESULT_WINDOW = 10_000

/** Without `track_total_hits`, Elasticsearch counts the documents only up to this number. */
const TRACKED_TOTAL = 10_000

interface Context {
  /**
   * The ids that the responses gave, in order. Elasticsearch can give a new id with each
   * page, and every id of a search context identifies the search context.
   */
  ids: string[]
  index: string
  /** The documents at the time of the search. A later change to the index does not change the pages. */
  documents: readonly string[]
  /** The place of the first document of the next page. */
  at: number
  size: number
  sorted: boolean
  total: string
}

/** The JSON text of documents. */
export function documentsOf(values: readonly unknown[]): string[] {
  return values.map((value) => JSON.stringify(value))
}

export async function startElasticsearch(indices: Record<string, readonly unknown[]> = {}): Promise<TestElasticsearch> {
  const contexts = new Set<Context>()
  const elasticsearch: TestElasticsearch = {
    url: "",
    indices: new Map(Object.entries(indices).map(([index, values]) => [index, documentsOf(values)])),
    requests: [],
    openContexts: () => contexts.size,
    expireContexts: () => {
      contexts.clear()
    },
    change: undefined,
    close: async () => {
      server.closeAllConnections()
      server.close()
      await once(server, "close")
    },
  }

  function page(context: Context, scroll: boolean, next = false): Answer {
    const hits = context.documents.slice(context.at, context.at + context.size).map((source, index) => {
      const sort = context.sorted ? `,"sort":[${context.at + index}]` : ""
      return `{"_index":${JSON.stringify(context.index)},"_type":"_doc","_id":"${randomBytes(15).toString("base64url")}","_score":${context.sorted ? "null" : "1.0"},"_source":${source}${sort}}`
    })
    context.at += hits.length
    const maxScore = context.sorted || context.documents.length === 0 ? "null" : "1.0"
    const scrollId = scroll ? `"_scroll_id":${JSON.stringify(context.ids.at(-1))},` : ""
    // Only the responses after the first page have the key. The value is true for a page that is full.
    const terminatedEarly = next ? `"terminated_early":${hits.length === context.size},` : ""
    return {
      status: 200,
      body: `{${scrollId}"took":1,"timed_out":false,${terminatedEarly}"_shards":{"total":1,"successful":1,"skipped":0,"failed":0},"hits":{"total":${context.total},"max_score":${maxScore},"hits":[${hits.join(",")}]}}`,
    }
  }

  function search(index: string, url: URL, body: Record<string, unknown>): Answer {
    const documents = elasticsearch.indices.get(index)
    if (documents === undefined) {
      const reason = { "type": "index_not_found_exception", "reason": `no such index [${index}]`, "resource.type": "index_or_alias", "resource.id": index, "index_uuid": "_na_", index }
      return { status: 404, body: JSON.stringify({ error: { root_cause: [reason], ...reason }, status: 404 }) }
    }
    const scroll = url.searchParams.has("scroll")
    const size = Number(url.searchParams.get("size") ?? body.size ?? 10)
    if (size > MAX_RESULT_WINDOW) {
      const reason = {
        type: "illegal_argument_exception",
        reason: scroll
          ? `Batch size is too large, size must be less than or equal to: [${MAX_RESULT_WINDOW}] but was [${size}]. Scroll batch sizes cost as much memory as result windows so they are controlled by the [index.max_result_window] index level setting.`
          : `Result window is too large, from + size must be less than or equal to: [${MAX_RESULT_WINDOW}] but was [${size}]. See the scroll api for a more efficient way to request large data sets. This limit can be set by changing the [index.max_result_window] index level setting.`,
      }
      return allShardsFailed(400, [{ shard: 0, index, node: "AAAAAAAAAAAAAAAAAAAAAA", reason }], { ...reason, caused_by: reason })
    }
    const exact = body.track_total_hits === true || documents.length <= TRACKED_TOTAL
    const context: Context = {
      ids: [newId()],
      index,
      documents: [...documents],
      at: 0,
      size,
      sorted: body.sort !== undefined,
      total: exact ? `{"value":${documents.length},"relation":"eq"}` : `{"value":${TRACKED_TOTAL},"relation":"gte"}`,
    }
    if (scroll) contexts.add(context)
    return page(context, scroll)
  }

  function contextOf(id: unknown): Context | undefined {
    return [...contexts].find((context) => context.ids.some((issued) => issued === id))
  }

  function nextPage(body: Record<string, unknown>): Answer {
    const context = contextOf(body.scroll_id)
    if (context === undefined) {
      const reason = { type: "search_context_missing_exception", reason: "No search context found for id [1]" }
      return allShardsFailed(404, [{ shard: -1, index: null, reason }], reason)
    }
    context.ids.push(newId())
    return page(context, true, true)
  }

  function clear(body: Record<string, unknown>): Answer {
    const context = contextOf(body.scroll_id)
    if (context === undefined) return { status: 404, body: "{\"succeeded\":true,\"num_freed\":0}" }
    contexts.delete(context)
    return { status: 200, body: "{\"succeeded\":true,\"num_freed\":1}" }
  }

  function answerOf(request: ReceivedRequest): Answer {
    if (request.body !== undefined && !/^application\/json\b/i.test(request.contentType ?? "")) {
      return { status: 406, body: JSON.stringify({ error: `Content-Type header [${request.contentType ?? ""}] is not supported`, status: 406 }) }
    }
    const url = new URL(request.path, "http://elasticsearch")
    const [first = "", second = "", ...rest] = url.pathname.split("/").filter((part) => part !== "").map(decodeURIComponent)
    const body = typeof request.body === "object" && request.body !== null ? request.body as Record<string, unknown> : {}
    const reads = request.method === "GET" || request.method === "POST"
    if (rest.length === 0 && first === "_search" && second === "scroll") {
      if (request.method === "DELETE") return clear(body)
      if (reads) return nextPage(body)
    } else if (rest.length === 0 && second === "_search" && reads) {
      return search(first, url, body)
    }
    return { status: 400, body: JSON.stringify({ error: `no handler found for uri [${request.path}] and method [${request.method}]` }) }
  }

  const server = createServer((incoming, response) => {
    const chunks: Buffer[] = []
    incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
    incoming.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8")
      const request: ReceivedRequest = {
        method: incoming.method ?? "",
        path: incoming.url ?? "",
        contentType: incoming.headers["content-type"],
        body: text === "" ? undefined : JSON.parse(text) as unknown,
      }
      elasticsearch.requests.push(request)
      const normal = answerOf(request)
      const answer = elasticsearch.change?.(request, normal) ?? normal
      if (answer === "cut") {
        // The header promises more bytes than the HTTP server sends.
        response.writeHead(200, { "Content-Type": "application/json; charset=UTF-8", "Content-Length": normal.body.length + 100 })
        response.write(normal.body.slice(0, Math.ceil(normal.body.length / 2)), () => incoming.socket.destroy())
        return
      }
      response.writeHead(answer.status, { "Content-Type": "application/json; charset=UTF-8" })
      response.end(answer.body)
    })
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  elasticsearch.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return elasticsearch
}

/**
 * The error of a search that failed on every shard. The reason of the shards is in
 * `root_cause`, and the error itself has the same type and the same reason for every cause.
 */
function allShardsFailed(status: number, failedShards: { shard: number, index: string | null, node?: string, reason: { type: string, reason: string } }[], causedBy: unknown): Answer {
  return {
    status,
    body: JSON.stringify({
      error: {
        root_cause: failedShards.map((shard) => shard.reason),
        type: "search_phase_execution_exception",
        reason: "all shards failed",
        phase: "query",
        grouped: true,
        failed_shards: failedShards,
        caused_by: causedBy,
      },
      status,
    }),
  }
}

/** An id of a search context. A real id is long text in base64, so the id has the characters `+`, `/`, and `=`. */
function newId(): string {
  return `${randomBytes(88).toString("base64")}+/==`
}
