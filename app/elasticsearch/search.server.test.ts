import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { documentsOf, startElasticsearch, type Answer, type Change, type TestElasticsearch } from "./_elasticsearch"
import { ExportError, baseAddress, configDocument, documents, type Page } from "./search.server"

let elasticsearch: TestElasticsearch

beforeEach(async () => {
  elasticsearch = await startElasticsearch()
})

afterEach(async () => {
  await elasticsearch.close()
})

/** The documents `{ n: 0 }`, `{ n: 1 }`, and so on. */
function numbered(count: number): { n: number }[] {
  return Array.from({ length: count }, (_, n) => ({ n }))
}

async function pagesOf(pageSize: number): Promise<Page[]> {
  const pages: Page[] = []
  for await (const page of documents(elasticsearch.url, "data", pageSize)) pages.push(page)
  return pages
}

/** The sentence of the failure of the export. A failure of another kind fails the test. */
async function failureOf(run: Promise<unknown>): Promise<string> {
  try {
    await run
  } catch (error) {
    if (error instanceof ExportError) return error.message
    throw error
  }
  throw new Error("The export did not fail.")
}

/** Changes the parsed body of an answer. */
function withBody(answer: Answer, change: (body: Record<string, unknown>) => void): Answer {
  const body = JSON.parse(answer.body) as Record<string, unknown>
  change(body)
  return { status: answer.status, body: JSON.stringify(body) }
}

/** Changes the answer to the request for the second page, and no other answer. */
function onSecondPage(change: (answer: Answer) => Answer | "cut"): Change {
  let scrolls = 0
  return (request, answer) => {
    if (request.method !== "POST" || request.path !== "/_search/scroll") return answer
    scrolls += 1
    return scrolls === 1 ? change(answer) : answer
  }
}

describe("baseAddress", () => {
  it.each([
    ["http://db:9200", "http://db:9200"],
    ["http://db:9200/", "http://db:9200"],
    ["HTTP://DB:9200", "http://db:9200"],
    ["https://search.example.org", "https://search.example.org"],
    ["http://127.0.0.1:19200/elasticsearch//", "http://127.0.0.1:19200/elasticsearch"],
    ["http://[::1]:9200", "http://[::1]:9200"],
  ])("gives, for %s, the address %s without a slash at the end", (url, base) => {
    expect(baseAddress(url)).toBe(base)
  })

  it.each([
    ["", "\"\" is not a URL."],
    ["elasticsearch", "\"elasticsearch\" is not a URL."],
    ["db:9200", "The Elasticsearch URL \"db:9200\" does not start with http:// or https://."],
    ["ftp://db:9200", "The Elasticsearch URL \"ftp://db:9200\" does not start with http:// or https://."],
    ["http://db:9200/?pretty", "The Elasticsearch URL \"http://db:9200/?pretty\" has a query or a fragment."],
    ["http://db:9200/#data", "The Elasticsearch URL \"http://db:9200/#data\" has a query or a fragment."],
  ])("refuses %j", (url, reason) => {
    expect(() => baseAddress(url)).toThrow(new ExportError(reason))
  })

  it.each([
    "http://elastic:media_elasticsearch_passwd@db:9200",
    "http://elastic@db:9200",
    "http://:media_elasticsearch_passwd@db:9200",
  ])("refuses the URL %s with credentials, and the reason does not have the credentials", (url) => {
    expect(() => baseAddress(url)).toThrow(new ExportError("The Elasticsearch URL has a user name or a password. The command reads only an Elasticsearch that answers without authentication."))
  })
})

describe("configDocument", () => {
  it("gives the only document of the config index", async () => {
    const config = { filter: { fields: [{ id: "sex", label: "Sex", form: { type: "checkbox" }, type: "string" }] }, selector: { dataAvailabilityLabel: "Data", dataType: [] } }
    elasticsearch.indices.set("config", documentsOf([config]))
    expect(await configDocument(elasticsearch.url)).toEqual(config)
  })

  it.each([0, 2, 3])("fails for a config index with %d documents", async (count) => {
    elasticsearch.indices.set("config", documentsOf(numbered(count)))
    expect(await failureOf(configDocument(elasticsearch.url))).toBe(`The config index of ${elasticsearch.url} has ${count} documents. The command needs a config index with one document.`)
  })

  it("fails with the reason of Elasticsearch if Elasticsearch has no config index", async () => {
    expect(await failureOf(configDocument(elasticsearch.url)))
      .toBe(`Elasticsearch answered the status 404 to POST ${elasticsearch.url}/config/_search: index_not_found_exception, no such index [config].`)
  })
})

describe("documents", () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])("gives every one of %d documents one time, in the order of the index, in pages of 3 documents or fewer", async (count) => {
    elasticsearch.indices.set("data", documentsOf(numbered(count)))
    const pages = await pagesOf(3)
    expect(pages.flatMap((page) => page.sources)).toEqual(numbered(count))
    expect(pages.filter((page) => page.sources.length > 3)).toEqual([])
    expect(pages.map((page) => page.total)).toEqual(pages.map(() => count))
    expect(pages.length).toBeGreaterThan(0)
  })

  it("counts every document of an index with more than 10,000 documents", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(10_001)))
    const pages = await pagesOf(1000)
    expect(pages[0]?.total).toBe(10_001)
    expect(pages.flatMap((page) => page.sources)).toEqual(numbered(10_001))
  })

  it("asks Elasticsearch, with every request for a page, to keep the search context", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    await pagesOf(3)
    const [first, ...next] = elasticsearch.requests.filter((request) => request.method === "POST")
    expect(first?.path).toBe("/data/_search?scroll=1m")
    expect(next.map((request) => [request.path, (request.body as { scroll?: unknown }).scroll])).toEqual([
      ["/_search/scroll", "1m"],
      ["/_search/scroll", "1m"],
      ["/_search/scroll", "1m"],
    ])
  })

  it("sends, with every request for a page, the id of the search context from the response before", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    const given: unknown[] = []
    elasticsearch.change = (_request, answer) => {
      given.push((JSON.parse(answer.body) as { _scroll_id?: unknown })._scroll_id)
      return answer
    }
    await pagesOf(3)
    const sent = elasticsearch.requests.slice(1).map((request) => (request.body as { scroll_id?: unknown }).scroll_id)
    // The first search, three requests for a page, and the request that clears the search context.
    expect(sent).toHaveLength(4)
    expect(new Set(given.slice(0, 4)).size).toBe(4)
    expect(sent).toEqual(given.slice(0, 4))
  })

  it("clears the search context after the last page", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    await pagesOf(3)
    expect(elasticsearch.openContexts()).toBe(0)
  })

  it("clears the search context if the caller stops before the last page", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    for await (const page of documents(elasticsearch.url, "data", 3)) {
      expect(page.sources).toEqual(numbered(3))
      expect(elasticsearch.openContexts()).toBe(1)
      break
    }
    expect(elasticsearch.openContexts()).toBe(0)
  })

  it("gives every document if Elasticsearch fails to clear the search context", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    elasticsearch.change = (request, answer) => (request.method === "DELETE" ? { status: 500, body: "{\"error\":{\"type\":\"exception\",\"reason\":\"failure\"},\"status\":500}" } : answer)
    expect((await pagesOf(3)).flatMap((page) => page.sources)).toEqual(numbered(7))
  })

  it("fails with the reason of Elasticsearch if Elasticsearch has no data index", async () => {
    expect(await failureOf(pagesOf(3)))
      .toBe(`Elasticsearch answered the status 404 to POST ${elasticsearch.url}/data/_search?scroll=1m: index_not_found_exception, no such index [data].`)
  })

  it("fails if no HTTP server answers at the address", async () => {
    const stopped = await startElasticsearch()
    await stopped.close()
    expect(await failureOf(documents(stopped.url, "data", 3).next()))
      .toBe(`The command cannot read ${stopped.url}/data/_search?scroll=1m (ECONNREFUSED).`)
  })

  const scrollFailures: [string, (answer: Answer) => Answer | "cut", (url: string) => string | RegExp][] = [
    [
      "an error of Elasticsearch",
      () => ({ status: 500, body: JSON.stringify({ error: { type: "circuit_breaking_exception", reason: "[parent] Data too large" }, status: 500 }) }),
      (url) => `Elasticsearch answered the status 500 to POST ${url}/_search/scroll: circuit_breaking_exception, [parent] Data too large.`,
    ],
    [
      "an error without a JSON body",
      () => ({ status: 503, body: "Service Unavailable" }),
      (url) => `Elasticsearch answered the status 503 to POST ${url}/_search/scroll.`,
    ],
    [
      "an error with a plain reason",
      () => ({ status: 406, body: JSON.stringify({ error: "Content-Type header [text/plain] is not supported", status: 406 }) }),
      (url) => `Elasticsearch answered the status 406 to POST ${url}/_search/scroll: Content-Type header [text/plain] is not supported.`,
    ],
    [
      "a body that is not JSON",
      () => ({ status: 200, body: "<html>a page of a proxy</html>" }),
      (url) => `The response of ${url}/_search/scroll is not JSON.`,
    ],
    [
      "a body that is not a search response",
      () => ({ status: 200, body: "{\"acknowledged\":true}" }),
      (url) => `The response of ${url}/_search/scroll does not have the form of a search response of Elasticsearch.`,
    ],
    [
      "the JSON value null",
      () => ({ status: 200, body: "null" }),
      (url) => `The response of ${url}/_search/scroll does not have the form of a search response of Elasticsearch.`,
    ],
    [
      "a search that timed out",
      (answer) => withBody(answer, (body) => {
        body.timed_out = true
      }),
      (url) => `The search of ${url}/_search/scroll timed out, so the response does not have every document.`,
    ],
    [
      "a search without the result of a shard",
      (answer) => withBody(answer, (body) => {
        body._shards = { total: 5, successful: 3, skipped: 0, failed: 2 }
      }),
      (url) => `The search of ${url}/_search/scroll failed on 2 of 5 shards, so the response does not have every document.`,
    ],
    [
      "a count that is a lower limit",
      (answer) => withBody(answer, (body) => {
        (body.hits as { total: unknown }).total = { value: 7, relation: "gte" }
      }),
      (url) => `The response of ${url}/_search/scroll does not have the form of a search response of Elasticsearch.`,
    ],
    [
      "a document without _source",
      (answer) => withBody(answer, (body) => {
        for (const hit of (body.hits as { hits: Record<string, unknown>[] }).hits) delete hit._source
      }),
      (url) => `The response of ${url}/_search/scroll does not have the form of a search response of Elasticsearch.`,
    ],
    [
      "a connection that closes in the middle of the body",
      () => "cut",
      (url) => new RegExp(`^The command cannot read ${url.replaceAll(".", "\\.")}/_search/scroll \\(.+\\)\\.$`),
    ],
  ]

  it.each(scrollFailures)("fails, and clears the search context, if the answer for the second page is %s", async (_name, change, reason) => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    elasticsearch.change = onSecondPage(change)
    const expected = reason(elasticsearch.url)
    const actual = await failureOf(pagesOf(3))
    if (typeof expected === "string") expect(actual).toBe(expected)
    else expect(actual).toMatch(expected)
    expect(elasticsearch.openContexts()).toBe(0)
  })

  it("fails with the reason of the shards if Elasticsearch removed the search context", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    const pages = documents(elasticsearch.url, "data", 3)
    expect((await pages.next()).value).toEqual({ total: 7, sources: numbered(3) })
    elasticsearch.expireContexts()
    expect(await failureOf(pages.next()))
      .toBe(`Elasticsearch answered the status 404 to POST ${elasticsearch.url}/_search/scroll: search_context_missing_exception, No search context found for id [1].`)
  })

  it("fails with the reason of the shards if the number of data entries of one request is over the limit of the index", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    expect(await failureOf(pagesOf(10_001))).toBe(
      `Elasticsearch answered the status 400 to POST ${elasticsearch.url}/data/_search?scroll=1m: illegal_argument_exception, `
      + "Batch size is too large, size must be less than or equal to: [10000] but was [10001]. Scroll batch sizes cost as much memory as result windows so they are controlled by the [index.max_result_window] index level setting.",
    )
  })

  it("fails, and clears the search context, if the first search timed out", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    elasticsearch.change = (request, answer) => (request.path.startsWith("/data/_search")
      ? withBody(answer, (body) => {
          body.timed_out = true
        })
      : answer)
    expect(await failureOf(pagesOf(3))).toBe(`The search of ${elasticsearch.url}/data/_search?scroll=1m timed out, so the response does not have every document.`)
    expect(elasticsearch.openContexts()).toBe(0)
  })

  it("fails if the first response has no id of a search context", async () => {
    elasticsearch.indices.set("data", documentsOf(numbered(7)))
    elasticsearch.change = (request, answer) => (request.path.startsWith("/data/_search")
      ? withBody(answer, (body) => {
          delete body._scroll_id
        })
      : answer)
    expect(await failureOf(pagesOf(3))).toBe(`The response of ${elasticsearch.url}/data/_search?scroll=1m does not have the form of a search response of Elasticsearch.`)
  })
})
