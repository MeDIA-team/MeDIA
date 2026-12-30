import { expect, test, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedDataTypeCounts, expectedFieldValues, expectedSampleRows } from "../../app/search/_model"
import type { Conditions, DataTypeMode, View } from "../../app/search/conditions"

import { ALL_PATIENTS, ALL_SAMPLES, CONFIG, SAMPLES, count, expectExampleData } from "./_data"
import { chipTexts, choicesOf, columnTexts, condition, openScreen, scrolledDown, viewLink, wheelOver, type Choice } from "./_screen"

const MALE: Conditions = conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] })

/** The largest number of values that a view lists for a field, and the number of values that a field lists at first. */
const LISTED = 30
const FIRST = 6

/** The choices of a `string` field with a few values, counted from the data entries: each value, and "no value". */
function fieldChoices(view: View, searched: Conditions, fieldId: string): Choice[] {
  const expected = expectedFieldValues(SAMPLES, view, searched, fieldId, { contains: "", limit: LISTED })
  const condition = searched.values.find((one) => one.field === fieldId)
  return [
    ...expected.values.map((item) => ({ text: item.value, count: count(item.count), checked: condition?.values.includes(item.value) ?? false })),
    { text: "(no value)", count: count(expected.noValue), checked: condition?.noValue ?? false },
  ]
}

/** The choices of the data types with the ids, counted from the data entries. */
function dataTypeChoices(view: View, searched: Conditions, ids: readonly string[], labels: readonly string[]): Choice[] {
  const counts = expectedDataTypeCounts(CONFIG, SAMPLES, view, searched)
  return ids.map((id, index) => ({ text: labels[index] ?? "", count: count(counts.get(id) ?? -1), checked: searched.dataTypes.ids.includes(id) }))
}

async function expectCounts(page: Page, searched: Conditions): Promise<void> {
  const expected = expectedCounts(SAMPLES, "patients", searched)
  await expect(page.getByText(`${count(expected.patients)} / ${count(ALL_PATIENTS)} patients`)).toBeVisible()
  await expect(page.getByText(`${count(expected.samples)} / ${count(ALL_SAMPLES)} samples`)).toBeVisible()
}

/** The query of the URL of the page, with the characters of the conditions as text. */
function queryOf(page: Page): string {
  return decodeURIComponent(new URL(page.url()).search)
}

test.beforeEach(async ({ page }) => {
  await expectExampleData(page)
})

test("the Conditions pane lists the values of a field with the count of each value, and the counts count the rows of the view", async ({ page }) => {
  const [inPatients, inSamples] = [fieldChoices("patients", conditions(), "sex"), fieldChoices("samples", conditions(), "sex")]
  expect(inPatients.map((choice) => choice.text)).toEqual(["Female", "Male", "(no value)"])
  expect(inPatients).not.toEqual(inSamples)

  await openScreen(page, "/patients")
  expect(await choicesOf(condition(page, "Sex"))).toEqual(inPatients)
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  expect(await choicesOf(condition(page, "Sex"))).toEqual(inSamples)
  // Every sample has a research, so the field has no choice "no value".
  expect((await choicesOf(condition(page, "Research"))).map((choice) => choice.text)).not.toContain("(no value)")
})

test("a press on a value searches with the value, a second value of the field widens the result, and a press on a selected value removes the value", async ({ page }) => {
  const maleOrNone = conditions({ values: [{ field: "sex", values: ["Male"], noValue: true }] })
  const none = conditions({ values: [{ field: "sex", values: [], noValue: true }] })
  await openScreen(page, "/samples?s.page=3")
  const sex = condition(page, "Sex")

  await sex.getByRole("checkbox", { name: "Male", exact: true }).click()
  // The table starts at the first page, because the conditions give other rows.
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expectCounts(page, MALE)
  expect(await chipTexts(page)).toEqual(["Sex: Male"])
  expect(await columnTexts(page, "Sample ID")).toEqual(expectedSampleRows(CONFIG, SAMPLES, MALE, { columns: [], sort: null, limit: 30, offset: 0 }).map((row) => row.sampleId))
  // The counts of the field do not use the condition of the field itself, and the counts of another field do.
  expect(await choicesOf(sex)).toEqual(fieldChoices("samples", MALE, "sex"))
  expect(fieldChoices("samples", MALE, "sex").map((choice) => choice.count)).toEqual(fieldChoices("samples", conditions(), "sex").map((choice) => choice.count))
  expect(await choicesOf(condition(page, "Disease category"))).toEqual(fieldChoices("samples", MALE, "diseaseCategory"))
  expect(fieldChoices("samples", MALE, "diseaseCategory")).not.toEqual(fieldChoices("samples", conditions(), "diseaseCategory"))

  await sex.getByRole("checkbox", { name: "(no value)" }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&none=sex$/)
  await expectCounts(page, maleOrNone)
  expect(await chipTexts(page)).toEqual(["Sex: Male, (no value)"])
  expect(expectedCounts(SAMPLES, "samples", maleOrNone).samples).toBeGreaterThan(expectedCounts(SAMPLES, "samples", MALE).samples)

  await sex.getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?none=sex$/)
  await expectCounts(page, none)
  expect(await choicesOf(sex)).toEqual(fieldChoices("samples", none, "sex"))

  // The step back of the browser returns to the conditions from before.
  await page.goBack()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&none=sex$/)
  await expectCounts(page, maleOrNone)
  await expect(sex.getByRole("checkbox", { name: "Male", exact: true })).toBeChecked()
})

test("the Space key changes a choice that has the focus", async ({ page }) => {
  await openScreen(page, "/patients")
  const male = condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true })
  await male.focus()
  await page.keyboard.press("Space")
  await expect(page).toHaveURL(/\/patients\?v\.sex=Male$/)
  await expect(male).toBeChecked()
  await expectCounts(page, MALE)
})

test("the Conditions pane scrolls in its place, and stays there after a change of a condition, so that a person sees the choice that changed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 })
  await openScreen(page, "/samples")
  const pane = page.getByRole("complementary", { name: "Conditions" })
  const other = condition(page, "Disease category").getByRole("checkbox", { name: "Other", exact: true })
  await expect(other).not.toBeInViewport()
  // A person scrolls the pane with the wheel of the mouse.
  await wheelOver(page, pane, "down")
  await other.scrollIntoViewIfNeeded()
  const before = await scrolledDown(pane)
  expect(before).toBeGreaterThan(0)
  // The pane scrolls, and the window does not: the counts above the table stay in sight.
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expectCounts(page, conditions())
  await expect(page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`)).toBeInViewport()
  // The title of the pane stays at the top of the pane.
  await expect(pane.getByRole("heading", { name: "Conditions" })).toBeInViewport()

  await other.click()
  await expect(page).toHaveURL(/\/samples\?v\.diseaseCategory=Other$/)
  await expect(other).toBeChecked()
  await expectCounts(page, conditions({ values: [{ field: "diseaseCategory", values: ["Other"], noValue: false }] }))
  expect(await scrolledDown(pane)).toBe(before)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test("a field lists its first values, a button shows the other values, and a selected value is always in sight", async ({ page }) => {
  const all = fieldChoices("samples", conditions(), "disease").slice(0, -1)
  expect(all.length).toBeGreaterThan(FIRST)
  expect(all.length).toBeLessThanOrEqual(LISTED)
  const noValue = fieldChoices("samples", conditions(), "disease").at(-1)
  const last = all.at(-1)?.text ?? ""

  await openScreen(page, "/samples")
  const disease = condition(page, "Disease")
  expect(await choicesOf(disease)).toEqual([...all.slice(0, FIRST), noValue])
  await disease.getByRole("button", { name: `${all.length - FIRST} more` }).click()
  expect(await choicesOf(disease)).toEqual([...all, noValue])

  await disease.getByRole("checkbox", { name: last, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`v\\.disease=${last}$`))
  await expect(disease.getByRole("checkbox", { name: last, exact: true })).toBeChecked()
  // The list stays open after the search.
  expect((await choicesOf(disease)).map((choice) => choice.text)).toEqual([...all.map((choice) => choice.text), "(no value)"])
  await disease.getByRole("button", { name: "Fewer values" }).click()
  expect((await choicesOf(disease)).map((choice) => choice.text)).toEqual([...all.slice(0, FIRST).map((choice) => choice.text), last, "(no value)"])

  // After a person opens the URL again, the list is closed, and the selected value is in the list.
  await openScreen(page, page.url())
  expect((await choicesOf(disease)).map((choice) => [choice.text, choice.checked])).toEqual([...all.slice(0, FIRST).map((choice) => [choice.text, false]), [last, true], ["(no value)", false]])
  await expect(disease.getByRole("button", { name: `${all.length - FIRST - 1} more` })).toBeVisible()
})

test("the limits of a range search after the Enter key and after the focus leaves the input, and not after each key", async ({ page }) => {
  const range = (min: number | null, max: number | null): Conditions => conditions({ ranges: [{ field: "age", min, max }] })
  await openScreen(page, "/samples")
  // The requests for the result of the view, after the request of the first result.
  const searches: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") searches.push(decodeURIComponent(new URL(request.url()).search))
  })
  const from = page.getByLabel("Age: from")
  const to = page.getByLabel("Age: to")

  await from.pressSequentially("20")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?min\.age=20$/)
  await expectCounts(page, range(20, null))
  expect(await chipTexts(page)).toEqual(["Age: from 20"])
  // One search for the limit 20, and no search for the limit 2.
  expect(searches.filter((search) => search.includes("min.age="))).toHaveLength(1)

  await to.pressSequentially("60")
  await page.getByRole("heading", { name: "Conditions" }).click()
  await expect(page).toHaveURL(/\/samples\?min\.age=20&max\.age=60$/)
  await expectCounts(page, range(20, 60))
  expect(await chipTexts(page)).toEqual(["Age: 20 – 60"])
  expect(expectedCounts(SAMPLES, "samples", range(20, 60)).samples).toBeLessThan(expectedCounts(SAMPLES, "samples", range(20, null)).samples)

  await from.fill("")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?max\.age=60$/)
  await expectCounts(page, range(null, 60))
  expect(await chipTexts(page)).toEqual(["Age: to 60"])

  // The focus leaves the two inputs without a change, and the view does not search again.
  await to.focus()
  await page.getByRole("heading", { name: "Conditions" }).click()
  await page.getByLabel("Sampling date: from").fill("2015-01-01")
  await page.getByLabel("Sampling date: from").press("Enter")
  await expect(page).toHaveURL(/\/samples\?max\.age=60&min\.samplingDate=2015-01-01$/)
  expect(searches).toEqual(["?min.age=20", "?min.age=20&max.age=60", "?max.age=60", "?max.age=60&min.samplingDate=2015-01-01"])
})

test("the limits of a range of dates search with the dates", async ({ page }) => {
  const searched = conditions({ ranges: [{ field: "samplingDate", min: "2015-01-01", max: "2016-12-31" }] })
  expect(expectedCounts(SAMPLES, "samples", searched).samples).toBeGreaterThan(0)
  await openScreen(page, "/patients")
  await page.getByLabel("Sampling date: from").fill("2015-01-01")
  await page.getByLabel("Sampling date: from").press("Enter")
  await expect(page).toHaveURL(/\/patients\?min\.samplingDate=2015-01-01$/)
  await page.getByLabel("Sampling date: to").fill("2016-12-31")
  await page.getByLabel("Sampling date: to").press("Enter")
  await expect(page).toHaveURL(/\/patients\?min\.samplingDate=2015-01-01&max\.samplingDate=2016-12-31$/)
  await expectCounts(page, searched)
  expect(await chipTexts(page)).toEqual(["Sampling date: 2015-01-01 – 2016-12-31"])
})

test("a limit that is not an integer shows a message and does not search", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male")
  const age = condition(page, "Age")
  const from = page.getByLabel("Age: from")

  await from.fill("2x")
  await from.press("Enter")
  await expect(age.getByRole("alert")).toHaveText("Enter an integer, or leave the limit empty.")
  await expect(from).toHaveAttribute("aria-invalid", "true")
  await expect(page.getByLabel("Age: to")).not.toHaveAttribute("aria-invalid")
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expectCounts(page, MALE)

  await from.fill(" 30 ")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=30$/)
  await expect(age.getByRole("alert")).toHaveCount(0)
  await expect(from).toHaveValue("30")
})

test("the tree of the data types opens a group, and the three modes combine the selected data types", async ({ page }) => {
  const ids = ["microbiome", "RNAseq"]
  const selected = (mode: DataTypeMode): Conditions => conditions({ dataTypes: { ids, mode } })
  // The three modes give three different results for these two data types.
  expect(new Set((["sample", "patient", "any"] as const).map((mode) => expectedCounts(SAMPLES, "samples", selected(mode)).samples)).size).toBe(3)
  const categoryA = ["skinImage", "microbiome", "cutometer"]
  const labelsA = ["Skin image", "Microbiome", "Cutometer"]

  await openScreen(page, "/patients")
  const dataType = condition(page, "Data type")
  // Every group is closed at first.
  expect(await choicesOf(dataType)).toEqual([])
  await dataType.locator("summary", { hasText: "Category A" }).click()
  expect(await choicesOf(dataType)).toEqual(dataTypeChoices("patients", conditions(), categoryA, labelsA))

  await dataType.getByRole("checkbox", { name: "Microbiome", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome$/)
  await dataType.locator("summary", { hasText: "Category B" }).click()
  await dataType.getByRole("checkbox", { name: "RNA-seq", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq$/)
  await expect(page.getByRole("radio", { name: "All in one sample" })).toBeChecked()
  await expectCounts(page, selected("sample"))
  expect(await chipTexts(page)).toEqual(["Data type, all in one sample: Microbiome, RNA-seq"])
  expect((await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("sample"), categoryA, labelsA))

  await page.getByRole("radio", { name: "All in one patient" }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq&mode=patient$/)
  await expect(page.getByRole("radio", { name: "All in one patient" })).toBeChecked()
  await expectCounts(page, selected("patient"))
  expect(await chipTexts(page)).toEqual(["Data type, all in one patient: Microbiome, RNA-seq"])
  expect((await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("patient"), categoryA, labelsA))

  await page.getByRole("radio", { name: "Any" }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq&mode=any$/)
  await expectCounts(page, selected("any"))
  expect((await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("any"), categoryA, labelsA))

  // The Samples view has the same conditions, and counts samples next to the data types.
  await viewLink(page, "Samples").click()
  await expect(page).toHaveURL(/\/samples\?dt=microbiome&dt=RNAseq&mode=any$/)
  await expectCounts(page, selected("any"))
  expect((await choicesOf(condition(page, "Data type"))).slice(0, 3)).toEqual(dataTypeChoices("samples", selected("any"), categoryA, labelsA))
})

test("a group with a selected data type is open when the view opens, and stays open after the data type leaves the condition", async ({ page }) => {
  // The data type is in a group in a group.
  await openScreen(page, "/samples?dt=cytokine")
  const dataType = condition(page, "Data type")
  expect((await choicesOf(dataType)).map((choice) => [choice.text, choice.checked])).toEqual([["Genome", false], ["Histology", false], ["血液検査データ", false], ["Cytokine", true], ["Nerve imaging", false]])

  await dataType.getByRole("checkbox", { name: "Cytokine" }).click()
  await expect(page).toHaveURL(/\/samples$/)
  await expectCounts(page, conditions())
  expect((await choicesOf(dataType)).map((choice) => choice.text)).toEqual(["Genome", "Histology", "血液検査データ", "Cytokine", "Nerve imaging"])
})

test("a condition above the table removes its condition, and \"Clear all\" removes every condition and keeps the table", async ({ page }) => {
  const maleFrom20: Conditions = { ...MALE, ranges: [{ field: "age", min: 20, max: null }] }
  await openScreen(page, "/samples?dt=genome&v.sex=Male&min.age=20&s.sort=f%3Aage&s.size=10")
  expect(await chipTexts(page)).toEqual(["Data type: Genome", "Sex: Male", "Age: from 20"])

  await page.getByRole("link", { name: "Remove the condition of Data type" }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=20&s\.sort=f%3Aage&s\.size=10$/)
  await expectCounts(page, maleFrom20)
  expect(await chipTexts(page)).toEqual(["Sex: Male", "Age: from 20"])

  await page.getByRole("link", { name: "Clear all" }).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage&s\.size=10$/)
  await expectCounts(page, conditions())
  await expect(page.getByRole("list", { name: "Conditions of the result" })).toHaveCount(0)
  // The pane follows the URL.
  await expect(page.getByLabel("Age: from")).toHaveValue("")
  await expect(condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true })).not.toBeChecked()
  await expect(page.getByText(`1–10 of ${count(ALL_SAMPLES)}`)).toBeVisible()
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText(/Age/)
})

test("a field with many values lists no value at first, and finds the values that contain the text of the input", async ({ page }) => {
  const found = (text: string, searched: Conditions = conditions()) => expectedFieldValues(SAMPLES, "samples", searched, "patientId", { contains: text, limit: LISTED })
  const asChoices = (values: { value: string, count: number }[], selected: readonly string[] = []): Choice[] => values.map((item) => ({ text: item.value, count: count(item.count), checked: selected.includes(item.value) }))
  const few = found("abc")
  expect(few.total).toBeGreaterThan(1)
  expect(few.total).toBeLessThanOrEqual(LISTED)
  const many = found("a")
  expect(many.total).toBeGreaterThan(LISTED)

  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  expect(await choicesOf(aid)).toEqual([])

  // The search does not compare the case of the ASCII letters, and does not use the spaces around the text.
  await input.fill(" ABC ")
  await expect(list.getByRole("checkbox")).toHaveCount(few.total)
  expect(await choicesOf(list)).toEqual(asChoices(few.values))
  await expect(aid.getByRole("status")).toHaveText("")

  // While the answer for another text is on its way, the pane does not show the values of the text from before.
  await page.route((url) => url.pathname === "/values" && url.searchParams.get("text") === "abcd", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await Promise.all([
    page.waitForRequest((request) => new URL(request.url()).searchParams.get("text") === "abcd"),
    input.fill("abcd"),
  ])
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect(list).toHaveCount(0)

  // The pane ends the request that is on its way, and does not tell that the request failed.
  await input.fill("a")
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect(list.getByRole("checkbox")).toHaveCount(LISTED)
  expect(await choicesOf(list)).toEqual(asChoices(many.values))
  await expect(aid.getByRole("status")).toHaveText(`The first ${LISTED} of ${count(many.total)} values. Enter more text for fewer values.`)

  await input.fill("no such id")
  await expect(aid.getByRole("status")).toHaveText("No value contains the text.")
  expect(await choicesOf(aid)).toEqual([])

  // A found value joins the condition, and stays in the pane after the text is gone.
  const picked = few.values[1]?.value ?? ""
  const withPicked = conditions({ values: [{ field: "patientId", values: [picked], noValue: false }] })
  await input.fill("abc")
  await list.getByRole("checkbox", { name: picked }).click()
  await expect(page).toHaveURL(new RegExp(`/samples\\?v\\.patientId=${picked}$`))
  await expectCounts(page, withPicked)
  // The found value of the condition is in the pane one time, at its place in the found values.
  expect(await choicesOf(aid)).toEqual(asChoices(few.values, [picked]))
  await input.fill("")
  await expect(list).toHaveCount(0)
  expect(await choicesOf(aid)).toEqual(asChoices([{ value: picked, count: expectedCounts(SAMPLES, "samples", withPicked).samples }], [picked]))
})

test("the Conditions pane tells that the values are not available if the web server does not return the values", async ({ page }) => {
  let answer: "failure" | "noData" = "failure"
  await page.route((url) => url.pathname === "/values", async (route) => {
    // An answer that is not an answer of the app, and the answer of the app without data.
    if (answer === "failure") await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
    else await route.fulfill({ status: 503, json: { status: "missing" } })
  })
  // The view opens again for each answer, so that the pane does not show the message of the answer from before.
  for (const kind of ["failure", "noData"] as const) {
    answer = kind
    await openScreen(page, "/samples")
    const aid = condition(page, "AID")
    await expect(aid.getByRole("status")).toHaveCount(0)
    await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("abc")
    await expect(aid.getByRole("status")).toHaveText("The values are not available. Open the page again.")
    expect(await choicesOf(aid)).toEqual([])
  }
})

test("the text about values that are not available leaves the pane after a person enters another text", async ({ page }) => {
  let requests = 0
  await page.route((url) => url.pathname === "/values", async (route) => {
    requests += 1
    if (requests === 1) {
      await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
      return
    }
    // The answer for the second text arrives late, so that the test sees the pane during the wait.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  await input.fill("abc")
  await expect(aid.getByRole("status")).toHaveText("The values are not available. Open the page again.")

  await input.fill("ab")
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect.poll(() => requests).toBe(2)
  // The pane waits for the answer, and does not repeat the text of the request that failed.
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  const found = expectedFieldValues(SAMPLES, "samples", conditions(), "patientId", { contains: "ab", limit: LISTED })
  expect(found.values.length).toBeGreaterThan(0)
  await expect(page.getByRole("list", { name: "Values of AID that contain the text" }).getByRole("checkbox")).toHaveCount(found.values.length)
  await expect(aid.getByText("The values are not available.")).toHaveCount(0)
})

test("the pane does not keep the found values of the conditions before if the web server does not return the values of the changed conditions", async ({ page }) => {
  await page.route((url) => url.pathname === "/values" && url.search.includes("v.sex"), async (route) => {
    await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
  })
  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("ab")
  await expect(list.getByRole("checkbox").first()).toBeVisible()

  // The counts of the found values belong to the conditions before the change.
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expect(aid.getByRole("status")).toHaveText("The values are not available. Open the page again.")
  await expect(list).toHaveCount(0)
})

test("the counts of the found values use the conditions of the other fields, also after the conditions change", async ({ page }) => {
  const found = (searched: Conditions) => expectedFieldValues(SAMPLES, "patients", searched, "patientId", { contains: "abc", limit: LISTED })
    .values.map((item) => ({ text: item.value, count: count(item.count), checked: false }))
  expect(found(MALE)).not.toEqual(found(conditions()))

  await openScreen(page, "/patients")
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("abc")
  await expect(list.getByRole("checkbox")).toHaveCount(found(conditions()).length)
  expect(await choicesOf(list)).toEqual(found(conditions()))

  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?v\.sex=Male$/)
  await expect.poll(() => choicesOf(list)).toEqual(found(MALE))
  await expect(page.getByRole("searchbox", { name: "Find a value of AID" })).toHaveValue("abc")
})

test("a second change before the result of the first change arrives keeps the first change", async ({ page }) => {
  const both: Conditions = { ...MALE, ranges: [{ field: "age", min: 20, max: null }] }
  // The result of the first change arrives late.
  await page.route((url) => url.pathname === "/result/samples" && url.search.includes("min.age=20") && !url.search.includes("v.sex"), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await openScreen(page, "/samples")
  await page.getByLabel("Age: from").fill("20")
  await page.getByLabel("Age: from").press("Enter")
  // The conditions above the table show the change before the result arrives.
  await expect(page.getByRole("list", { name: "Conditions of the result" })).toContainText("Age: from 20")
  expect(queryOf(page)).toBe("")

  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=20$/)
  await expectCounts(page, both)
  expect(await chipTexts(page)).toEqual(["Sex: Male", "Age: from 20"])
})
