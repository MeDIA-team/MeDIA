import { readFile } from "node:fs/promises"

import { expect, test, type Download, type Locator, type Page, type Request } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedMatchingIds, expectedTsv } from "../../app/search/_model"
import type { Column, Conditions } from "../../app/search/conditions"

import { ALL_COLUMNS, ALL_PATIENTS, ALL_SAMPLES, CONFIG, SAMPLES, count, expectSameLines, tokenOf } from "./_data"
import { chipTexts, columnBox, condition, conditionsPane, exportButton, headerTexts, openScreen, rowBox, selectionBar, storeColumns, storeSelection, viewLink } from "./_screen"

const MALE: Conditions = conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] })

const FIELDS = ALL_COLUMNS.filter((column) => column.kind === "field")
/** The columns of each view for a person who chose no columns. */
const FIRST_OF_SAMPLES = FIELDS
const FIRST_OF_PATIENTS = FIELDS.filter((column) => column.field !== "sampleId")

/** Some fields, and every column of two data types: the data availability and the meta fields. */
const CHOSEN = ALL_COLUMNS.filter((column) => (column.kind === "field" ? ["patientId", "sex", "age", "samplingDate"].includes(column.field) : ["skinImage", "medicationData"].includes(column.dataType)))

const field = (id: string): Column => ({ kind: "field", field: id })

const PROBLEM = "The web server did not create the TSV file. Reload the page, and export again."

/** The file that the browser saves after a press on the button. */
async function saved(page: Page, button: Locator): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()])
  return download
}

/** The text of the bytes of a saved file. A decoder removes a byte order mark by default, and the tests check the byte order mark. */
async function textOf(download: Download): Promise<string> {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(await download.path()))
}

/** The body that the browser sent in the field of the form of a request for a TSV export. */
function sentBody(request: Request): unknown {
  return JSON.parse(new URLSearchParams(request.postData() ?? "").get("body") ?? "null")
}

/** The body of a request for a TSV export, in the field of the form. */
function body(changed: Record<string, unknown> = {}): { form: Record<string, string> } {
  return { form: { body: JSON.stringify({ columns: ["f:sampleId", "f:sex"], selectedPatients: [], rows: null, time: "2026-12-30T093005", ...changed }) } }
}

test("the button next to the counts saves a file with every patient that matches the conditions, with the columns of the table, in the sort order of the table", async ({ page }) => {
  const searched: Conditions = { ...MALE, ranges: [{ field: "age", min: 20, max: null }] }
  const matching = expectedCounts(SAMPLES, "patients", searched).patients
  await openScreen(page, "/patients")
  await storeColumns(page, "patients", CHOSEN.map(tokenOf))
  // The second page of 10 rows: the file has the rows of every page.
  await openScreen(page, "/patients?v.sex=Male&min.age=20&p.sort=f%3Aage&p.desc=1&p.size=10&p.page=2")

  const button = exportButton(page, "matching")
  await expect(button).toHaveText(`Export TSV (${count(matching)} matching patients)`)
  const download = await saved(page, button)
  expect(download.suggestedFilename()).toMatch(/^MeDIA_patients_[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}\.tsv$/)
  const text = await textOf(download)
  expect(text).toBe(expectedTsv(CONFIG, SAMPLES, "patients", searched, null, CHOSEN, { by: field("age"), descending: true }))
  expect(text.split("\n")).toHaveLength(matching + 2)
  expect(matching).toBeGreaterThan(10)
  // The first line has the ids of the columns, and each line has one cell for each column.
  expect(text.split("\n")[0]).toBe(`\uFEFF${["patientId", "sex", "age", "samplingDate", "skinImage", "skinImage: Body Region", "skinImage: File Path", "skinImage: 撮影 部位/左右", "medicationData", "medicationData: File Path"].join("\t")}`)
  expect(text.split("\n").slice(0, -1).every((line) => line.split("\t").length === CHOSEN.length)).toBe(true)
  // The page stays, and tells no problem.
  expect(new URL(page.url()).pathname).toBe("/patients")
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("the file of all patients with every column has every value of the data entries, and a tab character and a newline character of a value are one space each", async ({ page }) => {
  const expected = expectedTsv(CONFIG, SAMPLES, "patients", conditions(), null, ALL_COLUMNS, null)
  // A data entry has a value with a tab character and a newline character.
  const note = "再検査\tあり\n要確認"
  expect(SAMPLES.some((sample) => sample.meta.get(JSON.stringify(["clinicalLabData", "備考"]))?.has(note) === true)).toBe(true)
  expect(expected).toContain("再検査 あり 要確認")
  await openScreen(page, "/patients")
  await storeColumns(page, "patients", ALL_COLUMNS.map(tokenOf))
  await openScreen(page, "/patients")

  const button = exportButton(page, "matching")
  await expect(button).toHaveText(`Export TSV (${count(ALL_PATIENTS)} matching patients)`)
  const text = await textOf(await saved(page, button))
  expectSameLines(text, expected)
  // No tab character of a value adds a cell, and no newline character of a value adds a line.
  expect(text.split("\n")).toHaveLength(ALL_PATIENTS + 2)
  expect(text.split("\n").slice(0, -1).every((line) => line.split("\t").length === ALL_COLUMNS.length)).toBe(true)
})

test("the file of the selected rows has every sample of the data after a person selects every sample", async ({ page }) => {
  const selected = expectedMatchingIds(SAMPLES, "samples", conditions())
  expect(selected).toHaveLength(ALL_SAMPLES)
  await openScreen(page, "/samples")
  // The ids are in another order than the rows of the file.
  await storeSelection(page, "samples", [...selected].reverse())
  await openScreen(page, "/samples?v.sex=Male")

  const button = exportButton(page, "selected")
  await expect(button).toHaveAccessibleName(`Export TSV (${count(ALL_SAMPLES)} selected samples)`)
  const [request, download] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/tsv/samples"),
    saved(page, button),
  ])
  // The body of the request has the id of every selected sample.
  expect(sentBody(request)).toMatchObject({ rows: [...selected].reverse() })
  const text = await textOf(download)
  expectSameLines(text, expectedTsv(CONFIG, SAMPLES, "samples", MALE, selected, FIRST_OF_SAMPLES, null))
  expect(text.split("\n")).toHaveLength(ALL_SAMPLES + 2)
})

test("the file of the Samples view has only the samples of the selected patients while the condition on the selected patients is active", async ({ page }) => {
  const patients = expectedMatchingIds(SAMPLES, "patients", conditions()).filter((_, index) => index % 7 === 0)
  const searched = conditions({ dataTypes: { ids: ["skinImage", "microbiome"], mode: "patient" }, selectedPatients: patients })
  const matching = expectedCounts(SAMPLES, "samples", searched).samples
  await openScreen(page, "/samples")
  await storeSelection(page, "patients", patients)
  await openScreen(page, "/samples?selected=1&dt=skinImage&dt=microbiome&mode=patient&s.sort=f%3AsamplingDate")

  const button = exportButton(page, "matching")
  await expect(button).toHaveText(`Export TSV (${count(matching)} matching samples)`)
  const [request, download] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/tsv/samples"),
    saved(page, button),
  ])
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?dt=skinImage&dt=microbiome&mode=patient&selected=1&s.sort=f:samplingDate")
  expect(sentBody(request)).toMatchObject({ columns: null, selectedPatients: patients, rows: null })
  expect(download.suggestedFilename()).toMatch(/^MeDIA_samples_[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}\.tsv$/)
  const text = await textOf(download)
  expect(text).toBe(expectedTsv(CONFIG, SAMPLES, "samples", searched, null, FIRST_OF_SAMPLES, { by: field("samplingDate"), descending: false }))
  expect(text.split("\n")).toHaveLength(matching + 2)
  // The condition changes the file: without the condition, more samples match.
  expect(matching).toBeGreaterThan(0)
  expect(matching).toBeLessThan(expectedCounts(SAMPLES, "samples", { ...searched, selectedPatients: null }).samples)
})

test("the button in the line of the selected rows saves a file with every selected patient, also a patient that does not match the conditions, and sends the ids in the body of the request", async ({ page }) => {
  const male = expectedMatchingIds(SAMPLES, "patients", MALE)
  const other = expectedMatchingIds(SAMPLES, "patients", conditions()).find((id) => !male.includes(id)) ?? ""
  // The data have no patient with the last id.
  const selected = [male[5] ?? "", other, male[0] ?? "", "no such patient"]
  await openScreen(page, "/patients")
  await storeSelection(page, "patients", selected)
  await openScreen(page, "/patients?v.sex=Male&p.sort=n&p.desc=1")

  const button = exportButton(page, "selected")
  await expect(button).toHaveText("Export TSV (4 selected)")
  await expect(button).toHaveAccessibleName("Export TSV (4 selected patients)")
  const [request, download] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/tsv/patients"),
    saved(page, button),
  ])
  // The name tells the file from a file with every matching patient.
  expect(download.suggestedFilename()).toMatch(/^MeDIA_patients_selected_[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}\.tsv$/)
  const text = await textOf(download)
  expect(text).toBe(expectedTsv(CONFIG, SAMPLES, "patients", MALE, selected, FIRST_OF_PATIENTS, { by: { kind: "matchingSamples" }, descending: true }))
  // The first line, and one line for each selected patient of the data.
  expect(text.split("\n")).toHaveLength(5)
  expect(text.split("\n").slice(1, -1).map((line) => line.split("\t")[1]).sort()).toEqual([male[0], male[5], other].sort())

  expect(request.method()).toBe("POST")
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?v.sex=Male&p.sort=n&p.desc=1")
  expect(sentBody(request)).toEqual({ columns: null, selectedPatients: [], rows: selected, time: expect.stringMatching(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}$/) as unknown })
  // The form does not keep the ids after the request.
  await expect.poll(() => page.locator("main form input[name=body]").evaluateAll((fields) => fields.map((one) => (one as HTMLInputElement).value))).toEqual(["", ""])
})

test("the Samples view saves a file with the selected samples, in the default order", async ({ page }) => {
  const all = expectedMatchingIds(SAMPLES, "samples", conditions())
  const selected = [all[40] ?? "", all[3] ?? "", all[2000] ?? ""]
  await openScreen(page, "/samples")
  await storeSelection(page, "samples", selected)
  // The selected samples are not samples of the selected patients, and the file has the selected samples.
  await storeSelection(page, "patients", ["no such patient"])
  await openScreen(page, "/samples?selected=1")

  const button = exportButton(page, "selected")
  await expect(button).toHaveText("Export TSV (3 selected)")
  await expect(button).toHaveAccessibleName("Export TSV (3 selected samples)")
  const text = await textOf(await saved(page, button))
  expect(text).toBe(expectedTsv(CONFIG, SAMPLES, "samples", conditions({ selectedPatients: ["no such patient"] }), selected, FIRST_OF_SAMPLES, null))
  expect(text.split("\n").slice(1, -1).map((line) => line.split("\t")[7])).toEqual([all[3], all[40], all[2000]])
  // No sample matches the condition, so a file of the matching samples would have no row, and the button tells why a person cannot press it.
  const matching = exportButton(page, "matching")
  await expect(matching).toHaveText("Export TSV (0 matching samples)")
  await expect(matching).toBeDisabled()
  await matching.locator("xpath=..").hover()
  await expect(conditionsPane(page).getByRole("tooltip")).toHaveText("No sample matches the conditions, so a TSV file would have no row.")

  // Without the condition, the request has no id of a selected patient, because the web server does not use the ids.
  await openScreen(page, "/samples")
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/tsv/samples"),
    saved(page, exportButton(page, "selected")),
  ])
  expect(sentBody(request)).toMatchObject({ selectedPatients: [], rows: selected })
})

test("a press while the view moves to other conditions exports the rows of the conditions that the chips show", async ({ page }) => {
  let delayed = 0
  await page.route((url) => url.pathname === "/result/samples" && url.search.includes("v.sex"), async (route) => {
    delayed += 1
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await openScreen(page, "/samples")
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male"])
  const [request, download] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/tsv/samples"),
    saved(page, exportButton(page, "matching")),
  ])
  // The view still has the result from before, and the export has the new condition.
  expect(delayed).toBe(1)
  await expect(page.locator("main")).toHaveAttribute("aria-busy", "true")
  expect(new URL(request.url()).search).toBe("?v.sex=Male")
  expect(await textOf(download)).toBe(expectedTsv(CONFIG, SAMPLES, "samples", MALE, null, FIRST_OF_SAMPLES, null))
})

test("the line of the selected rows has the button only with a selected row", async ({ page }) => {
  const [first = ""] = expectedMatchingIds(SAMPLES, "patients", conditions())
  await openScreen(page, "/patients")
  await expect(exportButton(page, "matching")).toBeVisible()
  await expect(exportButton(page, "selected")).toHaveCount(0)

  await rowBox(page, "patients", first).click()
  await expect(exportButton(page, "selected")).toHaveAccessibleName("Export TSV (1 selected patient)")
  // The button is in the line of the selected rows, and the button of the matching rows is not.
  await expect(selectionBar(page, "patients").getByRole("button", { name: /^Export TSV/ })).toHaveCount(1)

  await selectionBar(page, "patients").getByRole("button", { name: "Clear selection" }).click()
  await expect(exportButton(page, "selected")).toHaveCount(0)
})

test("the text about an export of the selected rows without a file leaves with the last selected row", async ({ page }) => {
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
  })
  const [first = ""] = expectedMatchingIds(SAMPLES, "patients", conditions())
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  await rowBox(page, "patients", first).click()
  await exportButton(page, "selected").click()
  await expect(bar.getByRole("alert")).toHaveText(PROBLEM)

  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expect(exportButton(page, "selected")).toHaveCount(0)
  await expect(bar.getByRole("alert")).toHaveCount(0)
  // The text belongs to the press from before, and does not come back with the button.
  await rowBox(page, "patients", first).click()
  await expect(exportButton(page, "selected")).toBeVisible()
  await expect(bar.getByRole("alert")).toHaveCount(0)
})

test("a view without a column cannot export, and tells why", async ({ page }) => {
  const [first = ""] = expectedMatchingIds(SAMPLES, "patients", conditions())
  await openScreen(page, "/patients")
  await storeColumns(page, "patients", [])
  await storeColumns(page, "samples", [])
  await storeSelection(page, "patients", [first])
  for (const view of ["patients", "samples"] as const) {
    await openScreen(page, `/${view}`)
    await expect(exportButton(page, "matching")).toBeDisabled()
    // The button tells why a person cannot press it, only while the pointer is on the button.
    const reason = exportButton(page, "matching").locator("xpath=following-sibling::*[@role='tooltip']")
    await expect(reason).toBeHidden()
    await reason.locator("xpath=..").hover()
    await expect(reason).toBeVisible()
    await expect(reason).toHaveText("The table has no column for a TSV file. Choose a column in the Columns pane.")
    await expect(reason).toBeInViewport({ ratio: 1 })
  }
  await openScreen(page, "/patients")
  await expect(exportButton(page, "selected")).toBeDisabled()

  // With a column, a person can press the two buttons.
  await storeColumns(page, "patients", ["f:sex"])
  await openScreen(page, "/patients")
  await expect(exportButton(page, "matching")).toBeEnabled()
  await expect(exportButton(page, "selected")).toBeEnabled()
  expect(await textOf(await saved(page, exportButton(page, "selected")))).toBe(expectedTsv(CONFIG, SAMPLES, "patients", conditions(), [first], [field("sex")], null))

  // A request has the columns of the storage. Therefore, the buttons follow the storage at once, and not the table, which changes after the next result arrives.
  await page.route((url) => url.pathname === "/result/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await columnBox(page, "Sex").click()
  await expect(exportButton(page, "matching")).toBeDisabled({ timeout: 1000 })
  await expect(exportButton(page, "selected")).toBeDisabled({ timeout: 1000 })
  await expect.poll(() => headerTexts(page)).toEqual(["Samples", "Sex"])
})

test.describe("in a browser with another time zone than the web server", () => {
  test.use({ timezoneId: "Asia/Tokyo" })

  test("the name of the file has the view, and the time of the clock of the browser", async ({ page }) => {
    // 03:04:05 on the next day in the time zone of the browser.
    await page.clock.setFixedTime(new Date("2026-01-02T18:04:05Z"))
    await openScreen(page, "/samples?v.sex=Male")
    expect((await saved(page, exportButton(page, "matching"))).suggestedFilename()).toBe("MeDIA_samples_2026-01-03T030405.tsv")
    await viewLink(page, "Patients").click()
    await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
    expect((await saved(page, exportButton(page, "matching"))).suggestedFilename()).toBe("MeDIA_patients_2026-01-03T030405.tsv")
  })
})

test("the view tells if the web server answers without a file, the page stays, and the next export removes the text", async ({ page }) => {
  let answer: "problem" | "no answer" | "file" = "problem"
  await page.route((url) => url.pathname === "/tsv/samples", async (route) => {
    // The web server answers a URL with a field that the data do not have with the status 400.
    if (answer === "problem") await route.continue({ url: `${new URL(route.request().url()).origin}/tsv/samples?v.height=1` })
    else if (answer === "no answer") await route.abort()
    else await route.continue()
  })
  await openScreen(page, "/samples?v.sex=Male")
  const rows = await page.locator("tbody tr").count()
  const frame = page.locator("iframe[name=tsv-export-samples-matching]")
  // A browser can tell that the empty frame loaded. The empty frame has no answer of the web server.
  const loadEmptyFrame = (): Promise<string> => frame.evaluate((frame: HTMLIFrameElement) => {
    frame.dispatchEvent(new Event("load"))
    return frame.contentWindow?.location.href ?? ""
  })
  expect(await loadEmptyFrame()).toBe("about:blank")
  await expect(page.getByRole("alert")).toHaveCount(0)

  await exportButton(page, "matching").click()
  await expect(page.getByRole("alert")).toHaveText(PROBLEM)
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/samples?v.sex=Male")
  await expect(page.locator("tbody tr")).toHaveCount(rows)

  answer = "file"
  const download = await saved(page, exportButton(page, "matching"))
  await expect(page.getByRole("alert")).toHaveCount(0)
  expect((await textOf(download)).startsWith("\uFEFF")).toBe(true)
  // The answer from before is not in the frame any more.
  expect(await loadEmptyFrame()).toBe("about:blank")
  await expect(page.getByRole("alert")).toHaveCount(0)

  answer = "no answer"
  await exportButton(page, "matching").click()
  await expect(page.getByRole("alert")).toHaveText(PROBLEM)
  await expect(page.locator("tbody tr")).toHaveCount(rows)
})

test("the button shows a turning mark for a moment after a press, because the browser saves the file without a change of the page", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male")
  const button = exportButton(page, "matching")
  const icon = button.locator("svg")
  await expect(icon).toHaveAttribute("data-icon", "download")
  await saved(page, button)
  await expect(icon).toHaveAttribute("data-icon", "loader")
  await expect(icon).toHaveAttribute("data-icon", "download")
})

test("a view does not tell a problem with the export of the other view", async ({ page }) => {
  let answered = false
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
    answered = true
  })
  await openScreen(page, "/patients")
  await page.locator("iframe[name=tsv-export-patients-matching]").evaluate((frame) => {
    frame.setAttribute("data-first", "")
  })
  await exportButton(page, "matching").click()
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expect.poll(() => answered).toBe(true)
  // The answer reaches the frame of the page a short time after the route answers, and a new frame then takes the place of the frame.
  await expect(page.locator("iframe[data-first]")).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("an export that starts before the web server answers another export saves its file, and the other export also saves its file", async ({ page }) => {
  const [first = ""] = expectedMatchingIds(SAMPLES, "patients", conditions())
  let requests = 0
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    requests += 1
    // The web server needs time before the first part of the export of every row.
    if (requests === 1) await new Promise((resolve) => setTimeout(resolve, 1500))
    // The browser can end the request during the wait.
    await route.continue().catch(() => undefined)
  })
  await openScreen(page, "/patients")
  await rowBox(page, "patients", first).click()
  const files: Download[] = []
  page.on("download", (file) => files.push(file))
  await exportButton(page, "matching").click()
  await expect.poll(() => requests).toBe(1)
  await exportButton(page, "selected").click()
  await expect.poll(() => files.length).toBe(2)
  expect((await Promise.all(files.map(textOf))).sort()).toEqual([
    expectedTsv(CONFIG, SAMPLES, "patients", conditions(), null, FIRST_OF_PATIENTS, null),
    expectedTsv(CONFIG, SAMPLES, "patients", conditions(), [first], FIRST_OF_PATIENTS, null),
  ].sort())
})

test("an export that starts before a move to the other view saves its file", async ({ page }) => {
  let answered = false
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    answered = true
    await route.continue()
  })
  await openScreen(page, "/patients?v.sex=Male")
  const download = page.waitForEvent("download")
  await exportButton(page, "matching").click()
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expect(exportButton(page, "matching")).toHaveText(/matching samples/)
  // The other view is open before the web server answers the request.
  expect(answered).toBe(false)
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^MeDIA_patients_/)
  expect(await textOf(file)).toBe(expectedTsv(CONFIG, SAMPLES, "patients", MALE, null, FIRST_OF_PATIENTS, null))
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("an export without a file is not a step of the history, so the step back of the browser opens the conditions from before and sends no request for an export", async ({ page }) => {
  let requests = 0
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    requests += 1
    await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
  })
  await openScreen(page, "/patients")
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?v\.sex=Male$/)
  const steps = await page.evaluate(() => window.history.length)
  for (const time of [1, 2, 3]) {
    await exportButton(page, "matching").click()
    await expect.poll(() => requests).toBe(time)
    await expect(page.getByRole("alert")).toHaveText(PROBLEM)
    // The text of the export before leaves at the press, and the answer comes a short time after the press.
    await page.waitForTimeout(300)
    await expect(page.getByRole("alert")).toHaveText(PROBLEM)
  }
  expect(await page.evaluate(() => window.history.length)).toBe(steps)

  await page.evaluate(() => {
    window.history.back()
  })
  await expect(page).toHaveURL(/\/patients$/)
  expect(requests).toBe(3)
})

test("an export that waits for the web server saves its file, also if the other export of the view gets no file two times during the wait", async ({ page }) => {
  const [first = ""] = expectedMatchingIds(SAMPLES, "patients", conditions())
  let waiting = 0
  let failed = 0
  await page.route((url) => url.pathname === "/tsv/patients", async (route) => {
    if ((sentBody(route.request()) as { rows: string[] | null }).rows === null) {
      waiting += 1
      await new Promise((resolve) => setTimeout(resolve, 3000))
      // The browser can end the request during the wait.
      await route.continue().catch(() => undefined)
      waiting -= 1
      return
    }
    failed += 1
    await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
  })
  await openScreen(page, "/patients")
  await rowBox(page, "patients", first).click()
  const download = page.waitForEvent("download")
  await exportButton(page, "matching").click()
  await expect.poll(() => waiting).toBe(1)
  for (const time of [1, 2]) {
    await exportButton(page, "selected").click()
    await expect.poll(() => failed).toBe(time)
    await expect(page.getByRole("alert")).toHaveText(PROBLEM)
  }
  // The web server did not answer the first request yet.
  expect(waiting).toBe(1)
  expect(await textOf(await download)).toBe(expectedTsv(CONFIG, SAMPLES, "patients", conditions(), null, FIRST_OF_PATIENTS, null))
})

test("the address of the export answers with a file to save, and answers a request with a problem with the status of the problem", async ({ page }) => {
  const file = await page.request.post("/tsv/samples?v.sex=Male&s.sort=f%3AsampleId&s.desc=1", body())
  expect(file.status()).toBe(200)
  expect(file.headers()["content-type"]).toBe("text/tab-separated-values; charset=utf-8")
  expect(file.headers()["content-disposition"]).toBe("attachment; filename=\"MeDIA_samples_2026-12-30T093005.tsv\"")
  const bytes = await file.body()
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  expect(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)).toBe(expectedTsv(CONFIG, SAMPLES, "samples", MALE, null, [field("sex"), field("sampleId")], { by: field("sampleId"), descending: true }))

  const ofUrl = await page.request.post("/tsv/samples?v.height=1", body())
  expect(ofUrl.status()).toBe(400)
  expect(await ofUrl.text()).toBe("The URL does not fit the loaded data.\nThe data have no field \"height\".")
  expect(ofUrl.headers()["content-disposition"]).toBeUndefined()

  for (const wrong of [body({ time: undefined }), body({ time: "2026-12-30T093005\"; filename=\"a.html" }), body({ rows: "S1" }), { form: { other: "{}" } }, { data: { columns: null, time: "2026-12-30T093005" } }]) {
    const ofBody = await page.request.post("/tsv/samples", wrong)
    expect(ofBody.status()).toBe(400)
    expect(await ofBody.text()).toBe("The body of the request is not a request for a TSV export.")
  }

  const ofView = await page.request.post("/tsv/rows", body())
  expect(ofView.status()).toBe(404)
  expect(await ofView.text()).toBe("The address is not the TSV export of a view.")
})
