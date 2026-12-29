import { afterEach, describe, expect, it, vi } from "vitest"

import { readViewBody, requestStoredView, requestView, resultPath } from "./view-request"

describe("readViewBody", () => {
  it("reads the texts of the columns", () => {
    expect(readViewBody({ columns: ["f:sex", "a:bloodTest"] })).toEqual({ columns: ["f:sex", "a:bloodTest"] })
    expect(readViewBody({ columns: [] })).toEqual({ columns: [] })
  })

  it("reads no columns from a body without columns, which is a person who chose no columns", () => {
    expect(readViewBody({ columns: null })).toEqual({ columns: null })
    expect(readViewBody({})).toEqual({ columns: null })
  })

  it("ignores another part of the body", () => {
    expect(readViewBody({ columns: ["f:sex"], other: 1 })).toEqual({ columns: ["f:sex"] })
  })

  it.each([
    [null],
    [undefined],
    ["{\"columns\":[]}"],
    [1],
    [[]],
    [["f:sex"]],
    [{ columns: "f:sex" }],
    [{ columns: [1] }],
    [{ columns: ["f:sex", null] }],
    [{ columns: { 0: "f:sex" } }],
    [{ columns: false }],
  ])("reads no body from the value %j, which the app does not send", (value) => {
    expect(readViewBody(value)).toBeNull()
  })
})

describe("requestView", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Replaces the request to the web server, and returns the requests that the app made. */
  function answer(response: () => Response): { url: string, init: RequestInit }[] {
    const requests: { url: string, init: RequestInit }[] = []
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      requests.push({ url, init })
      return Promise.resolve(response())
    })
    return requests
  }

  it("has an address for each view", () => {
    expect(resultPath("patients")).toBe("/result/patients")
    expect(resultPath("samples")).toBe("/result/samples")
  })

  it("sends the query of the view in the URL, and the columns in the body, and returns the answer", async () => {
    const requests = answer(() => Response.json({ status: "missing", view: "samples" }))
    const signal = new AbortController().signal
    const data = await requestView("samples", "?v.sex=male&s.page=2", { columns: ["f:sex", "m:[\"bloodTest\",\"IgE\"]"] }, signal)
    expect(data).toEqual({ status: "missing", view: "samples" })
    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe("/result/samples?v.sex=male&s.page=2")
    expect(requests[0]?.init.method).toBe("POST")
    expect(JSON.parse(requests[0]?.init.body as string)).toEqual({ columns: ["f:sex", "m:[\"bloodTest\",\"IgE\"]"] })
    expect(new Headers(requests[0]?.init.headers).get("Content-Type")).toBe("application/json")
    expect(requests[0]?.init.signal).toBe(signal)
  })

  it.each([400, 503])("returns the answer with the status %i, which has the reason for no result", async (status) => {
    answer(() => Response.json({ status: "invalidUrl", view: "patients", problems: ["a problem"] }, { status }))
    expect(await requestView("patients", "", { columns: null }, new AbortController().signal)).toEqual({ status: "invalidUrl", view: "patients", problems: ["a problem"] })
  })

  it("fails for an answer that is not JSON, which is not an answer of the app", async () => {
    answer(() => new Response("Bad Gateway", { status: 502, headers: { "Content-Type": "text/plain" } }))
    await expect(requestView("patients", "", { columns: null }, new AbortController().signal)).rejects.toThrow("502")
    answer(() => new Response(null, { status: 500 }))
    await expect(requestView("patients", "", { columns: null }, new AbortController().signal)).rejects.toThrow("500")
  })

  it("sends the query of the address of the router, and no columns from a storage without columns", async () => {
    const requests = answer(() => Response.json({ status: "missing", view: "patients" }))
    const request = new Request("http://localhost:8080/patients?v.sex=male&dt=a%26b")
    expect(await requestStoredView("patients", request)).toEqual({ status: "missing", view: "patients" })
    expect(requests[0]?.url).toBe("/result/patients?v.sex=male&dt=a%26b")
    expect(JSON.parse(requests[0]?.init.body as string)).toEqual({ columns: null })
    expect(requests[0]?.init.signal).toBe(request.signal)
  })
})
