import { expect, test, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedPatientRows, expectedSampleRows } from "../../app/search/_model"
import type { Column, Conditions, Sort } from "../../app/search/conditions"

import { ALL_PATIENTS, ALL_SAMPLES, CONFIG, SAMPLES, count, expectExampleData } from "./_data"
import { columnTexts, headerLink, headerTexts, openScreen, viewLink } from "./_screen"

const PATIENT_ID: Column = { kind: "field", field: "patientId" }
const SAMPLE_ID: Column = { kind: "field", field: "sampleId" }
const AGE: Column = { kind: "field", field: "age" }

const MALE_20_TO_60: Conditions = conditions({
  values: [{ field: "sex", values: ["Male"], noValue: false }],
  ranges: [{ field: "age", min: 20, max: 60 }],
})
const MALE_20_TO_60_QUERY = "v.sex=Male&min.age=20&max.age=60"

/** The ids of the samples of a page of the Samples view, counted from the data entries. */
function sampleIds(searched: Conditions, sort: Sort | null, offset: number, limit = 30): string[] {
  return expectedSampleRows(CONFIG, SAMPLES, searched, { columns: [], sort, limit, offset }).map((row) => row.sampleId)
}

async function expectCounts(page: Page, searched: Conditions): Promise<void> {
  const expected = expectedCounts(SAMPLES, "patients", searched)
  await expect(page.getByText(`${count(expected.patients)} / ${count(ALL_PATIENTS)} patients`)).toBeVisible()
  await expect(page.getByText(`${count(expected.samples)} / ${count(ALL_SAMPLES)} samples`)).toBeVisible()
}

/** The text of a cell of an integer field or a date field: more than three values are the smallest value and the largest value. */
function shortened(values: readonly (string | number)[]): string {
  if (values.length === 0) return "—"
  return values.length > 3 ? `${values[0] ?? ""} – ${values.at(-1) ?? ""}` : values.join(", ")
}

test.beforeEach(async ({ page }) => {
  await expectExampleData(page)
})

test("the Patients view shows the counts of all rows, and the first patients in the order of the patient ids", async ({ page }) => {
  await openScreen(page, "/patients")
  await expectCounts(page, conditions())

  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [PATIENT_ID, AGE], sort: null, limit: 30, offset: 0 })
  expect(rows).toHaveLength(30)
  expect(await headerTexts(page)).toEqual(["Matching samples", "Research", "AID", "Research ID", "Sex", "Age", "Disease category", "Disease", "Sampling date"])
  expect(await columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  expect(await columnTexts(page, "Matching samples")).toEqual(rows.map((row) => `${row.samples} of ${row.samples}`))
  // The ages of the samples of a patient: a cell with more than three ages has the smallest age and the largest age.
  const ages = rows.map((row) => shortened(row.cells[1] as number[]))
  expect(ages.some((text) => text.includes(" – "))).toBe(true)
  expect(await columnTexts(page, "Age")).toEqual(ages)
  await expect(page.getByText(`1–30 of ${count(ALL_PATIENTS)}`)).toBeVisible()
})

test("the Samples view shows the counts of all rows, and the first samples in the order of the patient ids and the sample ids", async ({ page }) => {
  await openScreen(page, "/samples")
  await expectCounts(page, conditions())

  expect(await headerTexts(page)).toEqual(["Research", "AID", "Research ID", "Sex", "Age", "Disease category", "Disease", "Sample ID", "Sampling date"])
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0))
  const rows = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [PATIENT_ID], sort: null, limit: 30, offset: 0 })
  expect(await columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  await expect(page.getByText(`1–30 of ${count(ALL_SAMPLES)}`)).toBeVisible()
})

test("the two views have the same counts for the same conditions, and a link of the bar keeps the conditions", async ({ page }) => {
  await openScreen(page, `/patients?${MALE_20_TO_60_QUERY}`)
  const expected = expectedCounts(SAMPLES, "patients", MALE_20_TO_60)
  expect(expected.patients).toBeGreaterThan(0)
  expect(expected.patients).toBeLessThan(ALL_PATIENTS)
  await expectCounts(page, MALE_20_TO_60)
  await expect(page.getByText(`1–30 of ${count(expected.patients)}`)).toBeVisible()

  await viewLink(page, "Samples").click()
  await expect(page).toHaveURL(new RegExp(`/samples\\?${MALE_20_TO_60_QUERY.replaceAll(".", "\\.")}$`))
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expectCounts(page, MALE_20_TO_60)
  await expect(page.getByText(`1–30 of ${count(expected.samples)}`)).toBeVisible()
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, null, 0))
})

test("the Patients view shows the number of matching samples of each patient, and sorts the patients by the number", async ({ page }) => {
  const genome = conditions({ dataTypes: { ids: ["genome"], mode: "sample" } })
  const sort: Sort = { by: { kind: "matchingSamples" }, descending: true }
  const rows = expectedPatientRows(CONFIG, SAMPLES, genome, { columns: [], sort, limit: 30, offset: 0 })
  // Some of these patients have samples that do not match.
  expect(rows.some((row) => row.matchingSamples < row.samples)).toBe(true)

  await openScreen(page, "/patients?dt=genome")
  await headerLink(page, "Matching samples").click()
  await expect(page).toHaveURL(/p\.sort=n$/)
  await headerLink(page, "Matching samples").click()
  await expect(page).toHaveURL(/p\.sort=n&p\.desc=1$/)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Matching samples/)
  expect(await columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  expect(await columnTexts(page, "Matching samples")).toEqual(rows.map((row) => `${row.matchingSamples} of ${row.samples}`))
})

test("a press on a header sorts the rows in ascending order, then in descending order, and then in the default order", async ({ page }) => {
  await openScreen(page, `/samples?${MALE_20_TO_60_QUERY}`)
  const header = headerLink(page, "Age")

  await header.click()
  await expect(page).toHaveURL(/s\.sort=f%3Aage$/)
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText(/Age/)
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, { by: AGE, descending: false }, 0))

  await header.click()
  await expect(page).toHaveURL(/s\.sort=f%3Aage&s\.desc=1$/)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, { by: AGE, descending: true }, 0))

  await header.click()
  await expect(page).toHaveURL(new RegExp(`${MALE_20_TO_60_QUERY.replaceAll(".", "\\.")}$`))
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, null, 0))
})

test("the links of the pages show the rows of the other pages, in the same sort order", async ({ page }) => {
  const sort: Sort = { by: SAMPLE_ID, descending: true }
  await openScreen(page, "/samples?s.sort=f%3AsampleId&s.desc=1")
  const pages = page.getByRole("navigation", { name: "Pages" })
  const lastPage = Math.ceil(ALL_SAMPLES / 30)

  await pages.getByRole("link", { name: "Next" }).click()
  await expect(page).toHaveURL(/s\.page=2$/)
  await expect(pages).toContainText(`Page 2 of ${count(lastPage)}`)
  await expect(page.getByText(`31–60 of ${count(ALL_SAMPLES)}`)).toBeVisible()
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, 30))

  await pages.getByRole("link", { name: "Last" }).click()
  await expect(pages).toContainText(`Page ${count(lastPage)} of ${count(lastPage)}`)
  const lastRows = sampleIds(conditions(), sort, (lastPage - 1) * 30)
  expect(lastRows.length).toBeGreaterThan(0)
  expect(await columnTexts(page, "Sample ID")).toEqual(lastRows)
  await expect(pages.getByRole("link", { name: "Next" })).toHaveCount(0)

  await pages.getByRole("link", { name: "Previous" }).click()
  await expect(pages).toContainText(`Page ${count(lastPage - 1)} of ${count(lastPage)}`)
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, (lastPage - 2) * 30))

  await pages.getByRole("link", { name: "First" }).click()
  await expect(pages).toContainText(`Page 1 of ${count(lastPage)}`)
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, 0))
})

test("a link of the number of rows of a page shows that number of rows from the first page", async ({ page }) => {
  await openScreen(page, "/samples?s.page=3")
  await page.getByRole("link", { name: "100", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?s\.size=100$/)
  await expect(page.getByText(`1–100 of ${count(ALL_SAMPLES)}`)).toBeVisible()
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0, 100))

  await page.getByRole("link", { name: "10", exact: true }).click()
  await expect(page.getByText(`1–10 of ${count(ALL_SAMPLES)}`)).toBeVisible()
  expect(await columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0, 10))
})

test("the table of a view is the same after a visit to the other view", async ({ page }) => {
  await openScreen(page, "/patients?p.sort=f%3Aage&p.desc=1&p.size=10")
  const ids = await columnTexts(page, "AID")
  expect(ids).toHaveLength(10)

  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  // The Samples view has its own table: the default order and 30 rows.
  await expect(page.getByText(`1–30 of ${count(ALL_SAMPLES)}`)).toBeVisible()
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)

  await viewLink(page, "Patients").click()
  await expect(page.getByText(`1–10 of ${count(ALL_PATIENTS)}`)).toBeVisible()
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)
  expect(await columnTexts(page, "AID")).toEqual(ids)
})

test("the first response of a view has no result, because only the browser has the columns of the view", async ({ page }) => {
  const response = await page.request.get("/samples?v.sex=Male")
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain("Loading the samples…")
  expect(html).not.toContain("<table")
})

test("a URL with a field that the data do not have gets the status 400 for its result, and the view shows the problem and no result", async ({ page }) => {
  const [response] = await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === "/result/samples"),
    page.goto("/samples?v.height=170&v.sex=Male"),
  ])
  expect(response.status()).toBe(400)
  await expect(page.getByText("The data have no field \"height\".")).toBeVisible()
  await expect(page.locator("table")).toHaveCount(0)

  await page.getByRole("link", { name: "Open the view without conditions" }).click()
  await expect(page).toHaveURL(/\/samples$/)
  await expectCounts(page, conditions())
})
