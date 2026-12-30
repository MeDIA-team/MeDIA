import { afterEach, describe, expect, it, vi } from "vitest"

import { fakeStorage } from "../_storage"
import { storedTexts } from "../browser-storage"

import { BODY_LIMIT, bodyOf, readSelectionBody, readViewBody, requestMatchingIds, requestStoredView, requestValues, requestView, resultPath } from "./view-request"

const NO_PATIENTS = { selectedPatients: [] }
/** The body of a request of a browser without stored columns and without a selected row. */
const NO_COLUMNS = { columns: null, ...NO_PATIENTS, selectedRows: [] }

describe("readViewBody", () => {
  it("reads the texts of the columns", () => {
    expect(readViewBody({ columns: ["f:sex", "a:bloodTest"] })).toEqual({ columns: ["f:sex", "a:bloodTest"], selectedPatients: [], selectedRows: [] })
    expect(readViewBody({ columns: [] })).toEqual({ columns: [], selectedPatients: [], selectedRows: [] })
  })

  it("reads no columns from a body without columns, which is a person who chose no columns", () => {
    expect(readViewBody({ columns: null })).toEqual({ columns: null, selectedPatients: [], selectedRows: [] })
    expect(readViewBody({})).toEqual({ columns: null, selectedPatients: [], selectedRows: [] })
  })

  it("reads the ids of the selected patients, and no id from a body without ids", () => {
    expect(readViewBody({ columns: ["f:sex"], selectedPatients: ["P2", "P1"] })).toEqual({ columns: ["f:sex"], selectedPatients: ["P2", "P1"], selectedRows: [] })
    expect(readViewBody({ selectedPatients: [] })).toEqual({ columns: null, selectedPatients: [], selectedRows: [] })
    expect(readViewBody({ selectedPatients: null })).toEqual({ columns: null, selectedPatients: [], selectedRows: [] })
    // A person who chose no columns also has selected patients.
    expect(readViewBody({ columns: null, selectedPatients: ["P1"] })).toEqual({ columns: null, selectedPatients: ["P1"], selectedRows: [] })
    expect(readViewBody({ selectedPatients: ["P1"] })).toEqual({ columns: null, selectedPatients: ["P1"], selectedRows: [] })
  })

  it("reads the ids of the selected rows, and no id from a body without ids", () => {
    expect(readViewBody({ selectedRows: ["S2", "S1"], selectedPatients: ["P1"] })).toEqual({ columns: null, selectedPatients: ["P1"], selectedRows: ["S2", "S1"] })
    expect(readViewBody({ selectedRows: null })).toEqual(NO_COLUMNS)
  })

  it("ignores another part of the body", () => {
    expect(readViewBody({ columns: ["f:sex"], other: 1 })).toEqual({ columns: ["f:sex"], selectedPatients: [], selectedRows: [] })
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
    [{ columns: ["f:sex"], selectedPatients: "P1" }],
    [{ columns: ["f:sex"], selectedPatients: [1] }],
    [{ selectedPatients: ["P1", null] }],
    [{ selectedPatients: { 0: "P1" } }],
    [{ selectedPatients: true }],
    [{ selectedRows: "S1" }],
    [{ selectedRows: [1] }],
    [{ selectedRows: { 0: "S1" } }],
  ])("reads no body from the value %j, which the app does not send", (value) => {
    expect(readViewBody(value)).toBeNull()
  })
})

describe("readSelectionBody", () => {
  it("reads the ids of the selected patients, and no id from a body without ids", () => {
    expect(readSelectionBody({ selectedPatients: ["P2", "P1"] })).toEqual({ selectedPatients: ["P2", "P1"] })
    expect(readSelectionBody({ selectedPatients: [""] })).toEqual({ selectedPatients: [""] })
    expect(readSelectionBody({ selectedPatients: [] })).toEqual({ selectedPatients: [] })
    expect(readSelectionBody({ selectedPatients: null })).toEqual({ selectedPatients: [] })
    expect(readSelectionBody({ columns: 1 })).toEqual({ selectedPatients: [] })
  })

  it.each([
    [null],
    [undefined],
    ["{\"selectedPatients\":[]}"],
    [1],
    [["P1"]],
    [{ selectedPatients: "P1" }],
    [{ selectedPatients: [1] }],
    [{ selectedPatients: ["P1", null] }],
    [{ selectedPatients: { 0: "P1" } }],
    [{ selectedPatients: false }],
  ])("reads no body from the value %j, which the app does not send", (value) => {
    expect(readSelectionBody(value)).toBeNull()
  })
})

describe("bodyOf", () => {
  const request = (body: string | null): Request => new Request("http://localhost/values", { method: "POST", body })

  it("is the value of a body with JSON", async () => {
    expect(await bodyOf(request("{\"selectedPatients\":[\"P1\"]}"))).toEqual({ selectedPatients: ["P1"] })
    expect(await bodyOf(request("null"))).toBeNull()
  })

  it("is undefined for a body that is not JSON, and for no body", async () => {
    expect(await bodyOf(request("{\"selectedPatients\":"))).toBeUndefined()
    expect(await bodyOf(request(""))).toBeUndefined()
    expect(await bodyOf(request(null))).toBeUndefined()
  })

  it("reads a body that has exactly the largest size", async () => {
    const value = await bodyOf(request(`"${"x".repeat(BODY_LIMIT - 2)}"`))
    expect((value as string).length).toBe(BODY_LIMIT - 2)
  })

  it("refuses a body that is one byte larger than the largest size with the status 413 and the reason", async () => {
    const refusal = await bodyOf(request(`"${"x".repeat(BODY_LIMIT - 1)}"`)).catch((error: unknown) => error)
    expect(refusal).toBeInstanceOf(Response)
    expect((refusal as Response).status).toBe(413)
    expect(await (refusal as Response).text()).toBe("The body of the request is larger than 64 MiB.")
  })

  // A cancel of the body closes the connection, and then the client does not get the answer.
  it("stops the read of a much larger body, and does not cancel the body", async () => {
    const chunk = new Uint8Array(2 ** 20).fill(0x20)
    let sent = 0
    let canceled = false
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent === 200) {
          controller.close()
          return
        }
        sent++
        controller.enqueue(chunk)
      },
      cancel() {
        canceled = true
      },
    })
    const large = new Request("http://localhost/result/samples", { method: "POST", body, duplex: "half" } as RequestInit)
    await expect(bodyOf(large)).rejects.toMatchObject({ status: 413 })
    // The unit is MiB. The stream can have a few chunks in its queue.
    expect(sent).toBeLessThan(70)
    expect(canceled).toBe(false)
  })
})

/** The origin of the page that sends the requests. The origin of a page never has a user name and a password. */
const PAGE_ORIGIN = "https://media.example:8443"

describe("a request to the web server", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Replaces the request to the web server, and returns the requests that the app made. */
  function answer(response: () => Response): { url: string, init: RequestInit }[] {
    const requests: { url: string, init: RequestInit }[] = []
    vi.stubGlobal("window", { location: { origin: PAGE_ORIGIN } })
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      requests.push({ url, init })
      return Promise.resolve(response())
    })
    return requests
  }

  it("has an address for the result of each view", () => {
    expect(resultPath("patients")).toBe("/result/patients")
    expect(resultPath("samples")).toBe("/result/samples")
  })

  it("sends the query of the view in the URL, and the columns, the selected patients, and the selected rows in the body, and returns the answer", async () => {
    const requests = answer(() => Response.json({ status: "missing", view: "samples" }))
    const signal = new AbortController().signal
    const body = { columns: ["f:sex", "m:[\"bloodTest\",\"IgE\"]"], selectedPatients: ["P1", "P 2"], selectedRows: ["S1", "S 2"] }
    const data = await requestView("samples", "?v.sex=male&s.page=2", body, signal)
    expect(data).toEqual({ status: "missing", view: "samples" })
    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe(`${PAGE_ORIGIN}/result/samples?v.sex=male&s.page=2`)
    expect(requests[0]?.init.method).toBe("POST")
    expect(JSON.parse(requests[0]?.init.body as string)).toEqual(body)
    expect(new Headers(requests[0]?.init.headers).get("Content-Type")).toBe("application/json")
    expect(requests[0]?.init.signal).toBe(signal)
  })

  it.each([400, 503])("returns the answer with the status %i, which has the reason for no result", async (status) => {
    answer(() => Response.json({ status: "invalidUrl", view: "patients", problems: ["a problem"] }, { status }))
    expect(await requestView("patients", "", NO_COLUMNS, new AbortController().signal)).toEqual({ status: "invalidUrl", view: "patients", problems: ["a problem"] })
  })

  it("fails for an answer that is not JSON, which is not an answer of the app", async () => {
    answer(() => new Response("Bad Gateway", { status: 502, headers: { "Content-Type": "text/plain" } }))
    await expect(requestView("patients", "", NO_COLUMNS, new AbortController().signal)).rejects.toThrow("502")
    await expect(requestValues("/values?view=samples&field=sex&text=m", NO_PATIENTS, new AbortController().signal)).rejects.toThrow("502")
    await expect(requestMatchingIds("/matching-ids/samples", NO_PATIENTS, new AbortController().signal)).rejects.toThrow("502")
    answer(() => new Response(null, { status: 500 }))
    await expect(requestView("patients", "", NO_COLUMNS, new AbortController().signal)).rejects.toThrow("500")
  })

  it("fails with the status of an answer that is not of the app, so that a view can tell the reason", async () => {
    answer(() => new Response(null, { status: 431 }))
    await expect(requestView("patients", "", NO_COLUMNS, new AbortController().signal)).rejects.toMatchObject({ status: 431 })
  })

  it("sends the selected patients in the body of a request for the values of a field, to the given address", async () => {
    const values = { status: "ready", field: "sex", text: "m", values: { values: [], total: 0, selected: [], noValue: 0 } }
    const requests = answer(() => Response.json(values))
    const signal = new AbortController().signal
    expect(await requestValues("/values?selected=1&view=samples&field=sex&text=m", { selectedPatients: ["P1"] }, signal)).toEqual(values)
    expect(requests[0]?.url).toBe(`${PAGE_ORIGIN}/values?selected=1&view=samples&field=sex&text=m`)
    expect(requests[0]?.init.method).toBe("POST")
    expect(JSON.parse(requests[0]?.init.body as string)).toEqual({ selectedPatients: ["P1"] })
    expect(requests[0]?.init.signal).toBe(signal)
  })

  it("sends the selected patients in the body of a request for the ids of the matching rows, to the given address", async () => {
    const requests = answer(() => Response.json({ status: "ready", ids: ["S1", "S2"] }))
    const signal = new AbortController().signal
    expect(await requestMatchingIds("/matching-ids/samples?v.sex=male&selected=1", { selectedPatients: ["P1", "P2"] }, signal)).toEqual({ status: "ready", ids: ["S1", "S2"] })
    expect(requests[0]?.url).toBe(`${PAGE_ORIGIN}/matching-ids/samples?v.sex=male&selected=1`)
    expect(requests[0]?.init.method).toBe("POST")
    expect(JSON.parse(requests[0]?.init.body as string)).toEqual({ selectedPatients: ["P1", "P2"] })
    expect(requests[0]?.init.signal).toBe(signal)
  })
})

describe("requestStoredView", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Replaces the request to the web server, and returns the requests that the app made. */
  function answer(): { url: string, body: unknown, signal: unknown }[] {
    const requests: { url: string, body: unknown, signal: unknown }[] = []
    vi.stubGlobal("window", { location: { origin: PAGE_ORIGIN } })
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      requests.push({ url, body: JSON.parse(init.body as string), signal: init.signal })
      return Promise.resolve(Response.json({ status: "missing", view: "patients" }))
    })
    return requests
  }

  const PATIENTS = "[\"P2\",\"P1\"]"
  const stored = (texts: Record<string, string> = {}) => storedTexts(() => fakeStorage(texts), null)

  it("sends the query of the address of the router, and no columns and no selected patient from a storage without a text", async () => {
    const requests = answer()
    const request = new Request("http://localhost:8080/patients?v.sex=male&dt=a%26b")
    expect(await requestStoredView("patients", request, stored())).toEqual({ data: { status: "missing", view: "patients" }, patientsText: null, selectedText: null })
    expect(requests).toEqual([{ url: `${PAGE_ORIGIN}/result/patients?v.sex=male&dt=a%26b`, body: NO_COLUMNS, signal: request.signal }])
  })

  it("sends the columns of the view of the request", async () => {
    const requests = answer()
    const texts = { "media.columns.samples": "[\"f:sex\"]", "media.columns.patients": "[\"f:age\"]" }
    await requestStoredView("samples", new Request("http://localhost:8080/samples"), stored(texts))
    await requestStoredView("patients", new Request("http://localhost:8080/patients"), stored(texts))
    expect(requests.map((request) => request.body)).toEqual([{ ...NO_COLUMNS, columns: ["f:sex"] }, { ...NO_COLUMNS, columns: ["f:age"] }])
  })

  it("sends the selected patients for the Samples view with the active condition, and returns the text of the storage", async () => {
    const requests = answer()
    const texts = { "media.selected.patients": PATIENTS, "media.selected.samples": "[\"S1\"]" }
    const sent = await requestStoredView("samples", new Request("http://localhost:8080/samples?v.sex=male&selected=1"), stored(texts))
    expect(sent.patientsText).toBe(PATIENTS)
    expect(requests).toMatchObject([{ url: `${PAGE_ORIGIN}/result/samples?v.sex=male&selected=1`, body: { columns: null, selectedPatients: ["P2", "P1"] } }])
  })

  it("sends no selected patient for the active condition without a selected patient", async () => {
    const requests = answer()
    const sent = await requestStoredView("samples", new Request("http://localhost:8080/samples?selected=1"), stored())
    expect(sent.patientsText).toBeNull()
    expect(requests[0]?.body).toEqual(NO_COLUMNS)
  })

  it.each([
    ["the Samples view without the condition", "samples", "?v.sex=male"],
    ["the Patients view, which does not have the condition", "patients", "?v.sex=male&selected=1"],
  ] as const)("sends no selected patient for %s, because the web server does not use the ids", async (_, view, search) => {
    const requests = answer()
    const sent = await requestStoredView(view, new Request(`http://localhost:8080/${view}${search}`), stored({ "media.selected.patients": PATIENTS }))
    expect(sent.patientsText).toBeNull()
    expect(requests[0]?.body).toMatchObject({ selectedPatients: [] })
  })

  it.each([
    ["samples", ["S1"], "[\"S1\"]"],
    ["patients", ["P2", "P1"], PATIENTS],
  ] as const)("sends the selected rows of the view %s, also without the condition on the selected patients, and returns the text of the storage", async (view, ids, text) => {
    const requests = answer()
    const texts = { "media.selected.patients": PATIENTS, "media.selected.samples": "[\"S1\"]" }
    const sent = await requestStoredView(view, new Request(`http://localhost:8080/${view}?v.sex=male`), stored(texts))
    expect(sent).toMatchObject({ patientsText: null, selectedText: text })
    expect(requests[0]?.body).toEqual({ columns: null, selectedPatients: [], selectedRows: ids })
  })

  it("uses the storage of the browser, which has no text on a server", async () => {
    const requests = answer()
    expect(await requestStoredView("samples", new Request("http://localhost:8080/samples?selected=1"))).toEqual({ data: { status: "missing", view: "patients" }, patientsText: null, selectedText: null })
    expect(requests[0]?.body).toEqual(NO_COLUMNS)
  })
})
