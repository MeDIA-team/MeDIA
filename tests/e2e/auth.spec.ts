import { expect, test } from "@playwright/test"

import { ALL_PATIENTS, count } from "./_data"
import { BASE_URL, CREDENTIALS } from "./_instance"
import { exportButton, openScreen } from "./_screen"

const JSON_BODY = { "Content-Type": "application/json" }

/**
 * A request of each kind that the web server answers, with the status of the answer to
 * a request that the web server accepts.
 */
const REQUESTS: { name: string, path: string, init: RequestInit, status: number }[] = [
  { name: "a view", path: "/patients?v.sex=Male", init: {}, status: 200 },
  { name: "the first page", path: "/", init: {}, status: 302 },
  { name: "the result of a view", path: "/result/samples", init: { method: "POST", headers: JSON_BODY, body: JSON.stringify({ columns: null }) }, status: 200 },
  { name: "the ids of the matching rows", path: "/matching-ids/patients", init: { method: "POST", headers: JSON_BODY, body: "{}" }, status: 200 },
  { name: "the values of a field", path: "/values?view=samples&field=sex&text=fe", init: { method: "POST", headers: JSON_BODY, body: "{}" }, status: 200 },
  {
    name: "the TSV export",
    path: "/tsv/samples",
    init: { method: "POST", body: new URLSearchParams({ body: JSON.stringify({ columns: null, selectedPatients: [], rows: [], time: "2027-01-01T000000" }) }) },
    status: 200,
  },
  { name: "the icon", path: "/favicon.ico", init: {}, status: 200 },
  { name: "a path without a route", path: "/no-such-path", init: {}, status: 404 },
]

/**
 * Sends a request to the instance from the process of the test, and not from the
 * browser. The request has exactly the given headers, so a request without an
 * `Authorization` header has no credentials.
 */
async function send(path: string, init: RequestInit, authorization?: string): Promise<{ status: number, challenge: string | null, text: string }> {
  const headers = { ...init.headers as Record<string, string> | undefined, ...(authorization === undefined ? {} : { Authorization: authorization }) }
  const response = await fetch(BASE_URL + path, { ...init, headers, redirect: "manual" })
  return { status: response.status, challenge: response.headers.get("www-authenticate"), text: await response.text() }
}

/** The header of a browser for a user name and a password: the two values in UTF-8, in base64. */
function basic(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`
}

test("a page that a person opens with a user name and a password in the address shows the result, and exports a TSV file", async ({ browser }) => {
  // This browser does not answer the question of an instance with the credentials of the
  // tests. The address of the first page has the credentials, like a bookmark of a person.
  // After that, the browser itself adds the credentials to each request of the page.
  const context = await browser.newContext({ httpCredentials: undefined })
  const page = await context.newPage()
  const first = new URL("/patients", BASE_URL)
  first.username = CREDENTIALS?.username ?? "media"
  first.password = CREDENTIALS?.password ?? "pass"
  await openScreen(page, first.href)

  // The result of the view is the answer to a request of the script of the page.
  const button = exportButton(page, "matching")
  await expect(button).toHaveText(`Export TSV (${count(ALL_PATIENTS)} matching patients)`)
  // The TSV export is the answer to the form of the page, in a frame.
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()])
  expect(download.suggestedFilename()).toMatch(/^MeDIA_patients_/)
  expect(await download.failure()).toBeNull()
  await context.close()
})

const REFUSED = { status: 401, challenge: "Basic realm=\"MeDIA\", charset=\"UTF-8\"", text: "The web server requires a user name and a password.\n" }

if (CREDENTIALS === null) {
  for (const { name, path, init, status } of REQUESTS) {
    test(`the instance without Basic authentication answers a request without credentials: ${name}`, async () => {
      expect(await send(path, init)).toMatchObject({ status, challenge: null })
      // A browser keeps the credentials of an origin, and sends the credentials also after the authentication is off.
      expect(await send(path, init, basic("media", "pass"))).toMatchObject({ status, challenge: null })
    })
  }
} else {
  const { username, password } = CREDENTIALS

  for (const { name, path, init, status } of REQUESTS) {
    test(`the instance with Basic authentication answers only a request with the credentials: ${name}`, async () => {
      expect(await send(path, init)).toEqual(REFUSED)
      expect(await send(path, init, basic(username, `${password}x`))).toEqual(REFUSED)
      expect(await send(path, init, basic(`${username}x`, password))).toEqual(REFUSED)
      expect(await send(path, init, basic(username, ""))).toEqual(REFUSED)
      expect(await send(path, init, basic(username, password).replace("Basic", "Bearer"))).toEqual(REFUSED)
      expect(await send(path, init, basic(username, password))).toMatchObject({ status, challenge: null })
    })
  }

  test("the instance with Basic authentication answers no file that a view loads to a request without credentials", async ({ page }) => {
    const loaded = new Set<string>()
    page.on("request", (request) => {
      const url = new URL(request.url())
      if (url.origin === new URL(BASE_URL).origin && request.method() === "GET") loaded.add(url.pathname + url.search)
    })
    await openScreen(page, "/patients")
    await openScreen(page, "/samples")

    const paths = [...loaded]
    expect(paths.filter((path) => path.endsWith(".js")).length).toBeGreaterThan(1)
    expect(paths.filter((path) => path.endsWith(".css")).length).toBeGreaterThan(0)
    const answers = await Promise.all(paths.map(async (path) => ({ path, ...await send(path, {}) })))
    expect(answers).toEqual(paths.map((path) => ({ path, ...REFUSED })))
    // The files are the files of the app: the web server answers each file to a request with the credentials.
    const accepted = await Promise.all(paths.map(async (path) => (await send(path, {}, basic(username, password))).status))
    expect(accepted).toEqual(paths.map(() => 200))
  })
}
