import { expect, test, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedPatientRows, expectedSampleRows } from "../../app/search/_model"
import type { Column, Conditions, Sort, View } from "../../app/search/conditions"
import type { Cell } from "../../app/search/rows.server"

import { ALL_COLUMNS, ALL_PATIENTS, ALL_SAMPLES, CONFIG, SAMPLES, cellText, count, headersOf, shownText, tokenOf } from "./_data"
import { cellOf, choose, chooser, chooserList, columnBox, columnTexts, condition, copyValue, currentPage, expectCounts, headerTexts, openScreen, pageLink, pagesNav, rowBox, scrolledDown, shownOpacity, shownRows, sortDirection, storeColumns, tableCells, tableScroller, tableShade, viewLink, wheelOver } from "./_screen"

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

/**
 * The cells of a page of 30 rows of a view, counted from the data entries, in the form of
 * the table. A row of the Patients view starts with the number of matching samples.
 *
 * @param offset The number of rows before the page.
 */
function expectedCells(view: View, columns: readonly Column[], searched: Conditions, sort: Sort | null, offset = 0): string[][] {
  const request = { columns, sort, limit: 30, offset }
  const texts = (cells: readonly Cell[]): string[] => columns.map((column, index) => cellText(column, cells[index] ?? []))
  if (view === "samples") return expectedSampleRows(CONFIG, SAMPLES, searched, request).map((row) => texts(row.cells))
  return expectedPatientRows(CONFIG, SAMPLES, searched, request).map((row) => [`${String(row.matchingSamples)} of ${String(row.samples)}`, ...texts(row.cells)])
}

test("the Patients view shows the counts of all rows, and the first patients in the order of the patient ids", async ({ page }) => {
  await openScreen(page, "/patients")
  await expectCounts(page, conditions())

  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [PATIENT_ID, AGE], sort: null, limit: 30, offset: 0 })
  expect(rows).toHaveLength(30)
  await expect.poll(() => headerTexts(page)).toEqual(["Samples", "Research", "AID", "Research ID", "Sex", "Age", "Disease category", "Disease", "Sampling date"])
  await expect.poll(() => columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  await expect.poll(() => columnTexts(page, "Samples")).toEqual(rows.map((row) => `${row.samples} of ${row.samples}`))
  // The ages of the samples of a patient: a cell with more than three ages has the smallest age and the largest age.
  const ages = rows.map((row) => cellText(AGE, row.cells[1] ?? []))
  expect(ages.some((text) => text.includes(" – "))).toBe(true)
  await expect.poll(() => columnTexts(page, "Age")).toEqual(ages)
  await expect(shownRows(page)).toHaveText(`1–30 / ${count(ALL_PATIENTS)}`)
})

test("the Samples view shows the counts of all rows, and the first samples in the order of the patient ids and the sample ids", async ({ page }) => {
  await openScreen(page, "/samples")
  await expectCounts(page, conditions())

  await expect.poll(() => headerTexts(page)).toEqual(["Research", "AID", "Research ID", "Sex", "Age", "Disease category", "Disease", "Sample ID", "Sampling date"])
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0))
  const rows = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [PATIENT_ID], sort: null, limit: 30, offset: 0 })
  await expect.poll(() => columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  await expect(shownRows(page)).toHaveText(`1–30 / ${count(ALL_SAMPLES)}`)
})

for (const view of ["patients", "samples"] as const) {
  test(`every cell of the first page of the ${view === "patients" ? "Patients" : "Samples"} view has the values of the data entries, for every column that the data have`, async ({ page }) => {
    const cells = expectedCells(view, ALL_COLUMNS, conditions(), null)
    expect(cells).toHaveLength(30)
    // The page has each form of a cell: no value, the two cells of a data availability column, and a text with a tab character and a newline character.
    const texts = cells.flat()
    expect(texts).toContain("—")
    expect(texts).toContain("Available")
    expect(texts).toContain("Not available")
    expect(texts.some((text) => text.includes(shownText("再検査\tあり\n要確認")))).toBe(true)
    if (view === "patients") {
      // A patient with more than three samples: the smallest date and the largest date, and three texts with the number of the other texts.
      expect(texts.some((text) => /^[0-9]{4}-[0-9]{2}-[0-9]{2} – [0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text))).toBe(true)
      expect(texts.some((text) => text.endsWith(" more"))).toBe(true)
    }

    await openScreen(page, `/${view}`)
    await storeColumns(page, view, ALL_COLUMNS.map(tokenOf))
    await openScreen(page, `/${view}`)
    await expect.poll(() => headerTexts(page)).toEqual([...(view === "patients" ? ["Samples"] : []), ...headersOf(ALL_COLUMNS)])
    await expect.poll(() => tableCells(page)).toEqual(cells)
  })
}

test("a press on the number of the other values of a cell shows every value of the cell, and a press on the same place shows three values again", async ({ page }) => {
  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [SAMPLE_ID], sort: null, limit: 30, offset: 0 }).map((row) => row.cells[0] as string[])
  const closed = rows.map((values) => cellText(SAMPLE_ID, values))
  // The first patient with more than three samples. Another patient of the page also has more than three samples.
  const index = rows.findIndex((values) => values.length > 3)
  const values = rows[index] ?? []
  expect(index).toBeGreaterThanOrEqual(0)
  expect(rows.filter((one) => one.length > 3).length).toBeGreaterThan(1)
  // The control that shows less is after the last value, so that it does not cut the values into two lists.
  const open = [...values, "Show less"].join("\n")

  await openScreen(page, "/patients")
  await storeColumns(page, "patients", ["f:patientId", "f:sampleId"])
  await openScreen(page, "/patients")
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(closed)
  const cell = await cellOf(page, "Sample ID", index)
  const last = cell.getByRole("button", { name: `Copy ${values.at(-1) ?? ""}`, exact: true })
  await expect(last).toBeHidden()

  await cell.getByText(`${String(values.length - 3)} more`, { exact: true }).click()
  await expect(last).toBeVisible()
  // The cells of the other rows do not change.
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(closed.map((text, row) => (row === index ? open : text)))

  await cell.getByText("Show less", { exact: true }).click()
  await expect(last).toBeHidden()
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(closed)
})

test("the bar at the top is pink in the Patients view and blue in the Samples view", async ({ page }) => {
  /** The part of red, green, and blue in the color of the bar, from 0 to 255. A bar without a color gives three zeros. */
  const barColor = async (): Promise<number[]> => (await page.locator("header").evaluate((bar) => getComputedStyle(bar).backgroundColor)).match(/\d+/g)?.slice(0, 3).map(Number) ?? []
  /** The name of the strongest part of a color, or `null` for a color with two strongest parts. */
  const strongest = (color: number[]): string | null => {
    const names = ["red", "green", "blue"].filter((_, index) => color[index] === Math.max(...color))
    return names.length === 1 ? names[0] ?? null : null
  }
  await openScreen(page, "/patients")
  expect(strongest(await barColor())).toBe("red")
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expect.poll(async () => strongest(await barColor())).toBe("blue")
})

test("the link of the open view has a white line below its text, inside the bar and away from the lower edge of the bar", async ({ page }) => {
  await openScreen(page, "/patients")
  // The line of a link: its color, its height, and its distances from the lower edge of the bar and from the text of the link, in pixels.
  const lineOf = (name: "Patients" | "Samples") => viewLink(page, name).evaluate((link) => {
    const line = getComputedStyle(link, "::after")
    const bar = link.closest("header")?.getBoundingClientRect().bottom ?? Number.NaN
    const text = document.createRange()
    text.selectNodeContents(link)
    const bottom = link.getBoundingClientRect().bottom - parseFloat(line.bottom)
    return {
      color: line.backgroundColor,
      height: parseFloat(line.height),
      fromEdge: bar - bottom,
      fromText: bottom - parseFloat(line.height) - text.getBoundingClientRect().bottom,
      width: link.getBoundingClientRect().width - parseFloat(line.left) - parseFloat(line.right),
      textWidth: text.getBoundingClientRect().width,
      roundEnd: parseFloat(line.borderTopLeftRadius),
    }
  })
  const open = await lineOf("Patients")
  expect(open.color).toBe("rgb(255, 255, 255)")
  expect(open.height).toBeGreaterThanOrEqual(3)
  expect(open.fromEdge).toBeGreaterThanOrEqual(4)
  expect(open.fromText).toBeGreaterThanOrEqual(0)
  // The line is as wide as the text, and has round ends.
  expect(Math.abs(open.width - open.textWidth)).toBeLessThanOrEqual(1)
  expect(open.roundEnd).toBeGreaterThanOrEqual(open.height / 2)
  // The link of the other view has no line.
  expect((await lineOf("Samples")).color).toBe("rgba(0, 0, 0, 0)")

  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await page.mouse.move(600, 400)
  await expect.poll(async () => (await lineOf("Samples")).color).toBe("rgb(255, 255, 255)")
  await expect.poll(async () => (await lineOf("Patients")).color).toBe("rgba(0, 0, 0, 0)")
})

test("the two views have the same counts for the same conditions, and a link of the bar keeps the conditions", async ({ page }) => {
  await openScreen(page, `/patients?${MALE_20_TO_60_QUERY}`)
  const expected = expectedCounts(SAMPLES, "patients", MALE_20_TO_60)
  expect(expected.patients).toBeGreaterThan(0)
  expect(expected.patients).toBeLessThan(ALL_PATIENTS)
  await expectCounts(page, MALE_20_TO_60)
  await expect(shownRows(page)).toHaveText(`1–30 / ${count(expected.patients)}`)

  await viewLink(page, "Samples").click()
  await expect(page).toHaveURL(new RegExp(`/samples\\?${MALE_20_TO_60_QUERY.replaceAll(".", "\\.")}$`))
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expectCounts(page, MALE_20_TO_60)
  await expect(shownRows(page)).toHaveText(`1–30 / ${count(expected.samples)}`)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, null, 0))
})

test("the Patients view shows the number of matching samples of each patient, and sorts the patients by the number", async ({ page }) => {
  const genome = conditions({ dataTypes: { ids: ["genome"], mode: "sample" } })
  const sort: Sort = { by: { kind: "matchingSamples" }, descending: true }
  const rows = expectedPatientRows(CONFIG, SAMPLES, genome, { columns: [], sort, limit: 30, offset: 0 })
  // Some of these patients have samples that do not match.
  expect(rows.some((row) => row.matchingSamples < row.samples)).toBe(true)

  await openScreen(page, "/patients?dt=genome")
  await choose(page, "Sort by", "Samples")
  await expect(page).toHaveURL(/p\.sort=n$/)
  await sortDirection(page).click()
  await expect(page).toHaveURL(/p\.sort=n&p\.desc=1$/)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText("Samples")
  await expect.poll(() => columnTexts(page, "AID")).toEqual(rows.map((row) => row.patientId))
  await expect.poll(() => columnTexts(page, "Samples")).toEqual(rows.map((row) => `${row.matchingSamples} of ${row.samples}`))
})

test("the sort order keeps the conditions: ascending, then descending, and then the default order", async ({ page }) => {
  await openScreen(page, `/samples?${MALE_20_TO_60_QUERY}`)

  await choose(page, "Sort by", "Age")
  await expect(page).toHaveURL(/s\.sort=f%3Aage$/)
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText(/Age/)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, { by: AGE, descending: false }, 0))

  await sortDirection(page).click()
  await expect(page).toHaveURL(/s\.sort=f%3Aage&s\.desc=1$/)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, { by: AGE, descending: true }, 0))

  await choose(page, "Sort by", "Default")
  await expect(page).toHaveURL(new RegExp(`${MALE_20_TO_60_QUERY.replaceAll(".", "\\.")}$`))
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(MALE_20_TO_60, null, 0))
})

test("the Samples view sorts by a text field in the order of the code points, by a meta field as text, and by a data availability column, and the rows without a value are last in both directions", async ({ page }) => {
  const disease: Column = { kind: "field", field: "disease" }
  const hasScore: Column = { kind: "availability", dataType: "cytokine" }
  const score: Column = { kind: "meta", dataType: "cytokine", key: "スコア (合計)" }
  // The columns of a table are in the order of the fields of the config file, and then of the data types.
  const columns = [disease, SAMPLE_ID, hasScore, score]
  const sortedBy = (by: Column, descending: boolean, offset = 0): string[][] => expectedCells("samples", columns, conditions(), { by, descending }, offset)
  const textsOf = (cells: string[][], column: Column): string[] => cells.map((row) => row[columns.indexOf(column)] ?? "")

  await openScreen(page, "/samples")
  await storeColumns(page, "samples", columns.map(tokenOf))
  await openScreen(page, "/samples")
  await expect.poll(() => headerTexts(page)).toEqual(headersOf(columns))

  // An uppercase letter is before a lowercase letter: the first disease is "AD", and not "acne", which is the first disease in the order of a dictionary.
  expect(SAMPLES.some((sample) => sample.values.get("disease")?.includes("acne") === true)).toBe(true)
  expect(textsOf(sortedBy(disease, false), disease).every((text) => text.split("\n")[0] === "AD")).toBe(true)
  await choose(page, "Sort by", "Disease")
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Adisease$/)
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(disease, false))

  // Some samples have no disease, and the first rows of the descending order have a disease.
  expect(SAMPLES.some((sample) => (sample.values.get("disease") ?? []).length === 0)).toBe(true)
  expect(textsOf(sortedBy(disease, true), disease)).not.toContain("—")
  await sortDirection(page).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Adisease&s\.desc=1$/)
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(disease, true))

  // A column from the list sorts in ascending order.
  await choose(page, "Sort by", "Cytokine: スコア (合計)")
  // The URL has the name of the meta field, with its space and its Japanese text.
  await expect.poll(() => new URL(page.url()).searchParams.get("s.sort")).toBe(tokenOf(score))
  expect(new URL(page.url()).searchParams.get("s.desc")).toBeNull()
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(score, false))
  // The values of a meta field are text, also for numbers: the second page has "10" after "1", and "2" is on a later page.
  expect(new Set(textsOf(sortedBy(score, false, 30), score))).toEqual(new Set(["1", "10"]))
  await pageLink(page, "next").click()
  await expect(currentPage(page)).toHaveText("2")
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(score, false, 30))
  // The URL shows the same rows after the page opens again.
  await openScreen(page, page.url())
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText("Cytokine: スコア (合計)")
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(score, false, 30))

  // The largest text is "9", and not the largest number. The other direction starts at the first page.
  expect(textsOf(sortedBy(score, true), score)[0]).toBe("9")
  await sortDirection(page).click()
  await expect.poll(() => new URL(page.url()).searchParams.get("s.desc")).toBe("1")
  await expect(currentPage(page)).toHaveText("1")
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(score, true))

  // A sample without the data is before a sample with the data.
  expect(new Set(textsOf(sortedBy(hasScore, false), hasScore))).toEqual(new Set(["Not available"]))
  expect(new Set(textsOf(sortedBy(hasScore, true), hasScore))).toEqual(new Set(["Available"]))
  await choose(page, "Sort by", "Cytokine: Data availability")
  await expect(page).toHaveURL(/\/samples\?s\.sort=a%3Acytokine$/)
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(hasScore, false))
  await sortDirection(page).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=a%3Acytokine&s\.desc=1$/)
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(hasScore, true))
})

test("the Patients view sorts by the smallest value of a cell in ascending order, and by the largest value in descending order", async ({ page }) => {
  const ige: Column = { kind: "meta", dataType: "clinicalLabData", key: "IgE (IU/mL)" }
  const columns = [PATIENT_ID, AGE, ige]
  const sortedBy = (by: Column, descending: boolean): string[][] => expectedCells("patients", columns, conditions(), { by, descending })
  // The ages of the patients of the first page, in ascending order of the smallest age of each patient.
  const ages = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [AGE], sort: { by: AGE, descending: false }, limit: 30, offset: 0 }).map((row) => row.cells[0] as number[])
  const smallest = ages.map((values) => values[0] ?? Number.NaN)
  const largest = ages.map((values) => values.at(-1) ?? Number.NaN)
  expect(smallest).toEqual([...smallest].sort((a, b) => a - b))
  // The order by the largest age is another order.
  expect(largest).not.toEqual([...largest].sort((a, b) => a - b))

  await openScreen(page, "/patients")
  await storeColumns(page, "patients", columns.map(tokenOf))
  await openScreen(page, "/patients?p.sort=f%3Aage")
  await expect.poll(() => headerTexts(page)).toEqual(["Samples", ...headersOf(columns)])
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(AGE, false))
  await sortDirection(page).click()
  await expect(page).toHaveURL(/\/patients\?p\.sort=f%3Aage&p\.desc=1$/)
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(AGE, true))

  // A cell of a meta field has texts: the smallest text and the largest text of the cell decide the place of the row.
  await choose(page, "Sort by", "血液検査データ: IgE (IU/mL)")
  await expect.poll(() => new URL(page.url()).searchParams.get("p.sort")).toBe(tokenOf(ige))
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(ige, false))
  await sortDirection(page).click()
  await expect.poll(() => new URL(page.url()).searchParams.get("p.desc")).toBe("1")
  await expect.poll(() => tableCells(page)).toEqual(sortedBy(ige, true))
})

/** The numbers of the pages that the list of pages above the table links to. The links to the page before and to the page after have no number. */
async function pageNumbers(page: Page): Promise<string[]> {
  return (await pagesNav(page).getByRole("link").allInnerTexts()).map((text) => text.trim()).filter((text) => text !== "")
}

test("the links of the pages show the rows of the other pages, in the same sort order", async ({ page }) => {
  const sort: Sort = { by: SAMPLE_ID, descending: true }
  await openScreen(page, "/samples?s.sort=f%3AsampleId&s.desc=1")
  const lastPage = Math.ceil(ALL_SAMPLES / 30)
  // The lists of pages below are the lists for 197 pages.
  expect(lastPage).toBe(197)
  await expect(currentPage(page)).toHaveText("1")
  // The list has the pages next to the page, then pages at steps that double, and the last page.
  await expect.poll(() => pageNumbers(page)).toEqual(["1", "2", "3", "4", "8", "16", "32", "64", "128", "197"])
  await expect(pageLink(page, "previous")).toHaveCount(0)

  await pageLink(page, "next").click()
  await expect(page).toHaveURL(/s\.page=2$/)
  await expect(currentPage(page)).toHaveText("2")
  await expect(shownRows(page)).toHaveText(`31–60 / ${count(ALL_SAMPLES)}`)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, 30))
  await expect.poll(() => pageNumbers(page)).toEqual(["1", "2", "3", "4", "5", "9", "17", "33", "65", "129", "197"])

  await pageLink(page, lastPage).click()
  await expect(currentPage(page)).toHaveText("197")
  const lastRows = sampleIds(conditions(), sort, (lastPage - 1) * 30)
  expect(lastRows.length).toBeGreaterThan(0)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(lastRows)
  await expect(shownRows(page)).toHaveText(`${count((lastPage - 1) * 30 + 1)}–${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)}`)
  await expect(pageLink(page, "next")).toHaveCount(0)
  await expect.poll(() => pageNumbers(page)).toEqual(["1", "70", "134", "166", "182", "190", "194", "195", "196", "197"])

  await pageLink(page, "previous").click()
  await expect(currentPage(page)).toHaveText("196")
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, (lastPage - 2) * 30))

  await pageLink(page, 1).click()
  await expect(currentPage(page)).toHaveText("1")
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, 0))

  // A page in the middle has three pages on each side, and then the pages at the steps.
  await pageLink(page, 8).click()
  await expect(currentPage(page)).toHaveText("8")
  await expect.poll(() => pageNumbers(page)).toEqual(["1", "5", "6", "7", "8", "9", "10", "11", "15", "23", "39", "71", "135", "197"])
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), sort, 7 * 30))
})

test("a table of one page has the rows of the page among all rows, and no link to a page", async ({ page }) => {
  const searched = conditions({ ranges: [{ field: "samplingDate", min: "2026-12-10", max: null }] })
  const samples = expectedCounts(SAMPLES, "samples", searched).samples
  expect(samples).toBeGreaterThan(30)
  expect(samples).toBeLessThanOrEqual(100)
  // The samples are two pages of 30 rows, and one page of 100 rows.
  await openScreen(page, "/samples?min.samplingDate=2026-12-10")
  await expect(pagesNav(page, "above")).toHaveText("12")
  await openScreen(page, "/samples?min.samplingDate=2026-12-10&s.size=100")
  for (const place of ["above", "below"] as const) {
    await expect(shownRows(page, place)).toHaveText(`1–${count(samples)} / ${count(samples)}`)
    await expect(pagesNav(page, place)).toHaveCount(0)
  }
})

test("the pages are above the table and below the table, and a step in one list changes the two lists", async ({ page }) => {
  await openScreen(page, "/samples")
  await expect(pagesNav(page, "above")).toBeInViewport()
  await expect(pagesNav(page, "below")).toBeInViewport()
  // The list above the table is above the header of the table, and the list below the table is below the last row in sight.
  const y = async (part: ReturnType<typeof pagesNav>): Promise<number> => (await part.boundingBox())?.y ?? Number.NaN
  expect(await y(pagesNav(page, "above"))).toBeLessThan(await y(page.locator("thead")))
  expect(await y(pagesNav(page, "below"))).toBeGreaterThan(await y(page.locator("thead")))
  await expect(shownRows(page, "below")).toHaveText(`1–30 / ${count(ALL_SAMPLES)}`)

  await pageLink(page, "next", "below").click()
  await expect(page).toHaveURL(/\/samples\?s\.page=2$/)
  for (const place of ["above", "below"] as const) {
    await expect(currentPage(page, place)).toHaveText("2")
    await expect(shownRows(page, place)).toHaveText(`31–60 / ${count(ALL_SAMPLES)}`)
  }
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 30))

  await pageLink(page, 3, "above").click()
  for (const place of ["above", "below"] as const) await expect(currentPage(page, place)).toHaveText("3")
  // Only the line above the table has the sort order and the number of rows of a page.
  await expect(chooser(page, "Sort by")).toHaveCount(1)
  await expect(chooser(page, "Rows per page")).toHaveCount(1)
})

test("the list of the numbers of rows of a page shows that number of rows from the first page", async ({ page }) => {
  await openScreen(page, "/samples?s.page=3")
  await expect(chooser(page, "Rows per page")).toHaveText("30")
  await expect(chooserList(page, "Rows per page")).toBeHidden()
  await chooser(page, "Rows per page").click()
  await expect(chooserList(page, "Rows per page").getByRole("link")).toHaveText(["10", "30", "100"])
  await expect(chooserList(page, "Rows per page").locator("[aria-current=true]")).toHaveText(["30"])
  await chooserList(page, "Rows per page").getByRole("link", { name: "100", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?s\.size=100$/)
  await expect(shownRows(page)).toHaveText(`1–100 / ${count(ALL_SAMPLES)}`)
  await expect(chooser(page, "Rows per page")).toHaveText("100")
  // The list closes after the choice.
  await expect(chooserList(page, "Rows per page")).toBeHidden()
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0, 100))

  await choose(page, "Rows per page", "10")
  await expect(shownRows(page)).toHaveText(`1–10 / ${count(ALL_SAMPLES)}`)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0, 10))
})

test("the list of the sort orders sorts by a column of the table from the first page, the control next to the list turns the direction around, and the default order returns", async ({ page }) => {
  const byAge = (descending: boolean): Sort => ({ by: AGE, descending })
  await openScreen(page, "/samples?s.page=2")
  await expect(chooser(page, "Sort by")).toHaveText("Default")
  // The default order has one direction.
  await expect(sortDirection(page)).toHaveAttribute("aria-disabled", "true")
  await chooser(page, "Sort by").click()
  await expect(chooserList(page, "Sort by").getByRole("link")).toHaveText(["Default", ...await headerTexts(page)])
  await expect(chooserList(page, "Sort by").locator("[aria-current=true]")).toHaveText(["Default"])

  await chooserList(page, "Sort by").getByRole("link", { name: "Age", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage$/)
  await expect(chooser(page, "Sort by")).toHaveText("Age")
  await expect(chooserList(page, "Sort by")).toBeHidden()
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText(/Age/)
  // The header shows the order of the next URL before the table shows the rows of the URL.
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), byAge(false), 0))

  await expect(sortDirection(page)).toHaveAccessibleName("Sort descending")
  await sortDirection(page).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage&s\.desc=1$/)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), byAge(true), 0))
  await expect(sortDirection(page)).toHaveAccessibleName("Sort ascending")
  await sortDirection(page).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage$/)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), byAge(false), 0))

  // A header of the table shows the sort order, and a press on a header does not change the order.
  await expect(page.locator("thead").getByRole("link")).toHaveCount(0)
  await page.locator("thead").getByRole("columnheader", { name: "Sex", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage$/)

  await choose(page, "Sort by", "Default")
  await expect(page).toHaveURL(/\/samples$/)
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(conditions(), null, 0))

  // The Patients view also sorts by the number of matching samples.
  await viewLink(page, "Patients").click()
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
  await chooser(page, "Sort by").click()
  await expect(chooserList(page, "Sort by").getByRole("link")).toHaveText(["Default", "Samples", "Research", "AID", "Research ID", "Sex", "Age", "Disease category", "Disease", "Sampling date"])
  await chooserList(page, "Sort by").getByRole("link", { name: "Samples", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?p\.sort=n$/)
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText("Samples")
})

test("the list of a control above the table closes after the Escape key, and after a press outside the list", async ({ page }) => {
  await openScreen(page, "/samples")
  const list = chooserList(page, "Sort by")
  await chooser(page, "Sort by").click()
  await expect(list).toBeVisible()
  // The list is above the header of the table: a press on a choice reaches the choice.
  await expect(list.getByRole("link", { name: "Age", exact: true })).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("Escape")
  await expect(list).toBeHidden()
  // The focus returns to the control, so that a person opens the list again with the keyboard.
  await expect(chooser(page, "Sort by")).toBeFocused()
  // The focus also returns from a choice of the list, which the browser hides with the list.
  await page.keyboard.press("Enter")
  await expect(list).toBeVisible()
  await page.keyboard.press("Tab")
  await expect(list.getByRole("link").first()).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(list).toBeHidden()
  await expect(chooser(page, "Sort by")).toBeFocused()

  await chooser(page, "Sort by").click()
  await expect(list).toBeVisible()
  await page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`).click()
  await expect(list).toBeHidden()
  await expect(page).toHaveURL(/\/samples$/)

  // The list of another control closes the first list.
  await chooser(page, "Sort by").click()
  await expect(list).toBeVisible()
  await chooser(page, "Rows per page").click()
  await expect(chooserList(page, "Rows per page")).toBeVisible()
  await expect(list).toBeHidden()
})

test("the table scrolls in its place, and the header of the table, the counts, and the pages stay in sight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/samples")
  const scroller = tableScroller(page)
  const header = page.locator("thead th").nth(1)
  const firstRow = page.locator("tbody tr").first()
  const lastRow = page.locator("tbody tr").last()
  const top = (await header.boundingBox())?.y
  await expect(firstRow).toBeInViewport()
  await expect(lastRow).not.toBeInViewport()

  // A person scrolls the table with the wheel of the mouse.
  await wheelOver(page, scroller, "down")
  await lastRow.scrollIntoViewIfNeeded()
  await expect(lastRow).toBeInViewport()
  await expect(firstRow).not.toBeInViewport()
  // The table scrolls, and the window does not.
  expect(await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight <= window.innerHeight])).toEqual([0, true])
  expect((await header.boundingBox())?.y).toBe(top)
  await expect(page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`)).toBeInViewport()
  await expect(pagesNav(page, "above")).toBeInViewport()
  await expect(pagesNav(page, "below")).toBeInViewport()
  await expect(page.getByRole("complementary", { name: "Columns" }).getByRole("heading", { name: "Columns" })).toBeInViewport()

  // The table has more columns than its place is wide, and scrolls to the last column in the same place.
  const lastHeader = page.locator("thead th").last()
  await expect(lastHeader).not.toBeInViewport()
  await wheelOver(page, scroller, "right")
  await lastHeader.scrollIntoViewIfNeeded()
  await expect(lastHeader).toBeInViewport()
  expect(await page.evaluate(() => [window.scrollX, document.documentElement.scrollWidth <= window.innerWidth])).toEqual([0, true])
})

test("the table has a shadow at an edge only while rows or columns are out of sight at the edge", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/samples")
  const scroller = tableScroller(page)
  // At first, rows are out of sight below, and columns are out of sight at the right.
  await expect(tableShade(page, "bottom")).toBeVisible()
  await expect(tableShade(page, "right")).toBeVisible()
  await expect(tableShade(page, "top")).toHaveCount(0)

  await wheelOver(page, scroller, "down")
  await expect(tableShade(page, "top")).toBeVisible()
  // The shadow is below the header of the table, and not on the header.
  // The cells of the header stay at the top, and not the element of the header.
  const headBottom = await page.locator("thead th").first().evaluate((cell) => cell.getBoundingClientRect().bottom)
  expect(Math.round((await tableShade(page, "top").boundingBox())?.y ?? Number.NaN)).toBe(Math.round(headBottom))
  await page.locator("tbody tr").last().scrollIntoViewIfNeeded()
  await scroller.evaluate((part) => {
    part.scrollTop = part.scrollHeight
  })
  await expect(tableShade(page, "bottom")).toHaveCount(0)

  await scroller.evaluate((part) => {
    part.scrollLeft = part.scrollWidth
  })
  await expect(tableShade(page, "right")).toHaveCount(0)
  await scroller.evaluate((part) => {
    part.scrollLeft = 0
    part.scrollTop = 0
  })
  await expect(tableShade(page, "right")).toBeVisible()
  await expect(tableShade(page, "top")).toHaveCount(0)

  // A table that fits in its place has no shadow.
  await page.setViewportSize({ width: 1280, height: 2400 })
  for (const name of ["Research", "AID", "Research ID", "Disease category", "Disease", "Sampling date"]) await columnBox(page, name).click()
  await expect.poll(() => headerTexts(page)).toEqual(["Sex", "Age", "Sample ID"])
  await expect.poll(() => scroller.evaluate((part) => part.scrollWidth <= part.clientWidth && part.scrollHeight <= part.clientHeight)).toBe(true)
  for (const edge of ["top", "bottom", "right"] as const) await expect(tableShade(page, edge)).toHaveCount(0)
})

test("the column of the checkboxes and the column of the matching samples stay at the left edge while the table scrolls to the right, with a shadow at their right edge", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/patients")
  const scroller = tableScroller(page)
  const first = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 1, offset: 0 })[0]?.patientId ?? ""
  const box = rowBox(page, "patients", first)
  const matching = page.locator("thead th").nth(1)
  const firstCell = page.locator("tbody tr").first().locator("td").nth(1)
  const research = page.locator("thead th").nth(2)
  const scrollTo = (left: number): Promise<void> => scroller.evaluate((part, x) => {
    part.scrollLeft = x
  }, left)
  const x = async (part: typeof box): Promise<number> => Math.round((await part.boundingBox())?.x ?? Number.NaN)
  const right = async (part: typeof box): Promise<number> => Math.round(await part.evaluate((element) => element.getBoundingClientRect().right))
  // The line and the shadow at the right edge of a cell are a part that the cell draws after its content: "none" for a cell without the part.
  const shadow = (part: typeof box): Promise<string> => part.evaluate((element) => getComputedStyle(element, "::after").content)
  const before = { box: await x(box), matching: await x(matching), firstCell: await x(firstCell), research: await x(research) }
  // The two columns are next to each other, and the next column starts at their right edge.
  expect(await right(page.locator("thead th").first())).toBe(before.matching)
  expect(await right(matching)).toBe(before.research)
  expect(await shadow(matching)).toBe("none")
  expect(await shadow(firstCell)).toBe("none")

  await wheelOver(page, scroller, "right")
  // The column of the patient ids is not at the left edge yet.
  await scrollTo(100)
  expect(await x(box)).toBe(before.box)
  expect(await x(matching)).toBe(before.matching)
  expect(await x(firstCell)).toBe(before.firstCell)
  expect(await x(research)).toBeLessThan(before.research)
  await expect.poll(() => shadow(matching)).not.toBe("none")
  expect(await shadow(firstCell)).not.toBe("none")
  // Only the last column that stays has the shadow.
  expect(await shadow(page.locator("thead th").first())).toBe("none")
  // A person selects a row while the first columns of the table are out of sight.
  await box.click()
  await expect(box).toBeChecked()
  // The cells that stay cover the cells behind them: a cell that stays is not see-through, also in a selected row.
  expect(await firstCell.evaluate((cell) => getComputedStyle(cell).backgroundColor)).not.toMatch(/rgba\(.*, 0\)|transparent/)

  await scrollTo(0)
  await expect.poll(() => shadow(matching)).toBe("none")

  // The Samples view has only the column of the checkboxes at the left edge, until the table scrolls to the column of the sample ids.
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  const sampleBox = page.locator("thead th").first()
  const sampleFirst = page.locator("thead th").nth(1)
  const [boxBefore, firstBefore] = [await x(sampleBox), await x(sampleFirst)]
  await wheelOver(page, tableScroller(page), "right")
  expect(await x(sampleBox)).toBe(boxBefore)
  expect(await x(sampleFirst)).toBeLessThan(firstBefore)
  await expect.poll(() => shadow(sampleBox)).not.toBe("none")
})

for (const { view, header, id, others } of [{ view: "patients", header: "AID", id: "f:patientId", others: 2 }, { view: "samples", header: "Sample ID", id: "f:sampleId", others: 1 }] as const) {
  test(`the column ${header} of the ids of the rows moves with the table to the left edge of the ${view} view, stays there with the shadow, and moves back`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 })
    await openScreen(page, `/${view}`)
    // The table is wide enough to scroll far past the column.
    await storeColumns(page, view, ["f:research", id, "f:samplingDate", ...ALL_COLUMNS.filter((column) => column.kind === "availability").map(tokenOf)])
    await openScreen(page, `/${view}`)
    const scroller = tableScroller(page)
    const index = (await headerTexts(page)).indexOf(header) + 1
    const [head, cell] = [page.locator("thead th").nth(index), page.locator("tbody tr").nth(3).locator("td").nth(index)]
    const [last, next] = [page.locator("thead th").nth(others - 1), page.locator("thead th").nth(index + 1)]
    const edges = async (part: typeof head): Promise<{ left: number, right: number }> => part.evaluate((element) => {
      const box = element.getBoundingClientRect()
      return { left: Math.round(box.left), right: Math.round(box.right) }
    })
    const shadow = (part: typeof head): Promise<string> => part.evaluate((element) => getComputedStyle(element, "::after").content)
    const scrollTo = (left: number): Promise<void> => scroller.evaluate((part, x) => {
      part.scrollLeft = x
    }, left)
    // The columns before the ids that stay end here. The ids have their place among the chosen columns, after the column of the research.
    const place = (await edges(last)).right
    const before = await edges(head)
    const distance = before.left - place
    expect(distance).toBeGreaterThan(100)

    await scrollTo(distance - 40)
    expect((await edges(head)).left).toBe(place + 40)
    await expect.poll(() => shadow(last)).not.toBe("none")
    expect(await shadow(head)).toBe("none")

    await scrollTo(distance + 30)
    expect((await edges(head)).left).toBe(place)
    expect((await edges(cell)).left).toBe(place)
    await expect.poll(() => shadow(head)).not.toBe("none")
    expect(await shadow(cell)).not.toBe("none")
    // Only the last column that stays has the shadow.
    expect(await shadow(last)).toBe("none")
    // The cell of the next column is behind the ids, and the color of the ids covers it.
    expect((await edges(next)).left).toBeLessThan((await edges(head)).right)
    expect(await cell.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toMatch(/rgba\(.*, 0\)|transparent/)
    const { left, right } = await edges(cell)
    expect(await cell.evaluate((element, x) => element.contains(document.elementFromPoint(x, element.getBoundingClientRect().top + 8)), Math.round((left + right) / 2))).toBe(true)

    // The rows of another page have other widths, and the ids are still next to the other columns that stay.
    await pageLink(page, "next").click()
    await expect(currentPage(page)).toHaveText("2")
    await expect.poll(async () => (await edges(head)).left - (await edges(last)).right).toBe(0)

    await scrollTo(0)
    await expect.poll(async () => (await edges(head)).left - (await edges(last)).right).toBeGreaterThan(100)
    await expect.poll(() => shadow(head)).toBe("none")
  })
}

test("the column of the patient ids is narrow, and a table without the column of the ids has only the other columns at the left edge", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  for (const view of ["patients", "samples"] as const) {
    await openScreen(page, `/${view}`)
    const width = (await page.getByRole("columnheader", { name: "AID", exact: true }).boundingBox())?.width ?? Number.NaN
    expect(width).toBeGreaterThan(120)
    expect(width).toBeLessThan(150)
  }
  await columnBox(page, "Sample ID").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Sample ID")
  await tableScroller(page).evaluate((part) => {
    part.scrollLeft = part.scrollWidth
  })
  // The patient ids are not the ids of the rows of the Samples view.
  const right = await page.locator("thead th").first().evaluate((element) => element.getBoundingClientRect().right)
  expect(await page.getByRole("columnheader", { name: "AID", exact: true }).evaluate((element) => element.getBoundingClientRect().left)).toBeLessThan(right)
})

test("a long value shows its start and its end, and a press copies the whole value", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const path: Column = { kind: "meta", dataType: "clinicalLabData", key: "File Path" }
  const searched = conditions({ dataTypes: { ids: ["clinicalLabData"], mode: "sample" } })
  const value = (expectedSampleRows(CONFIG, SAMPLES, searched, { columns: [path], sort: null, limit: 1, offset: 0 })[0]?.cells[0] as string[])[0] ?? ""
  expect(value.length).toBeGreaterThan(40)
  await openScreen(page, "/samples")
  await storeColumns(page, "samples", ["f:sampleId", tokenOf(path)])
  await openScreen(page, "/samples?dt=clinicalLabData")
  const shown = copyValue(page, value)
  // For example, "/data/clinicalLabData/R00099908-20200321.txt" is "/data/clinicalLab…0099908-20200321.txt".
  await expect(shown).toHaveText(`${value.slice(0, 17)}…${value.slice(-22)}`)
  await expect(shown).toHaveAttribute("title", value)
  expect(await shown.locator("span").first().evaluate((text) => text.scrollWidth <= text.clientWidth || text.clientWidth === 0)).toBe(true)
  await shown.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value)
})

test("a press on a text value copies the whole value, also a value that the cell cuts, and the value shows a check mark for a short time", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  // The copy of a selection does not work, so only the Clipboard API copies.
  await page.addInitScript(() => {
    Object.defineProperty(document, "execCommand", { value: () => false })
  })
  const first = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 1, offset: 0 })[0]
  const patientId = first?.patientId ?? ""
  const sampleId = first?.sampleId ?? ""
  await openScreen(page, "/samples")
  const row = page.locator("tbody tr").first()
  const aid = row.getByRole("button", { name: `Copy ${patientId}`, exact: true })
  const icon = aid.locator("svg")
  const copied = row.getByRole("status").filter({ hasText: "Copied" })
  // The cell shows only the start of the id of the patient.
  expect(await aid.locator("span").first().evaluate((text) => text.scrollWidth > text.clientWidth)).toBe(true)
  await expect(icon).toBeHidden()
  await expect(copied).toHaveCount(0)

  await aid.hover()
  await expect(icon).toBeVisible()
  await expect(icon).toHaveAttribute("data-icon", "copy")
  // The icon is in the space before the next column, and the columns do not move for the icon.
  const iconBox = await icon.boundingBox() ?? { x: Number.NaN, width: Number.NaN }
  const nextText = await row.locator("td").nth(3).getByRole("button").boundingBox() ?? { x: Number.NaN }
  const ownText = await aid.boundingBox() ?? { x: Number.NaN, width: Number.NaN }
  expect(iconBox.x).toBeGreaterThanOrEqual(ownText.x + ownText.width)
  expect(iconBox.x + iconBox.width).toBeLessThan(nextText.x)

  await page.evaluate(() => navigator.clipboard.writeText("another text"))
  await aid.click()
  await expect(icon).toHaveAttribute("data-icon", "check")
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(patientId)
  await expect(copied).toHaveCount(1)
  // The check mark stays after the pointer leaves the value, and the icon returns after a short time.
  await page.mouse.move(0, 0)
  await expect(icon).toBeVisible()
  await expect(icon).toHaveAttribute("data-icon", "copy", { timeout: 5000 })
  await expect(icon).toBeHidden()
  await expect(copied).toHaveCount(0)

  await copyValue(page, sampleId).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(sampleId)
})

test("a press copies the value in a page without the Clipboard API, such as a page from plain http, and the focus stays on the value", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  // The page keeps a way to read the clipboard, and loses the Clipboard API.
  await page.addInitScript(() => {
    const clipboard = navigator.clipboard
    Object.assign(window, { readCopiedText: () => clipboard.readText(), writeCopiedText: (text: string) => clipboard.writeText(text) })
    Object.defineProperty(navigator, "clipboard", { value: undefined })
  })
  const sampleId = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 1, offset: 0 })[0]?.sampleId ?? ""
  await openScreen(page, "/samples")
  expect(await page.evaluate(() => typeof navigator.clipboard)).toBe("undefined")
  const value = copyValue(page, sampleId)
  // The clipboard has another text, for example the id that another test copied.
  await page.evaluate(() => (window as unknown as { writeCopiedText: (text: string) => Promise<void> }).writeCopiedText("another text"))
  await value.click()
  await expect(value.locator("svg")).toHaveAttribute("data-icon", "check")
  expect(await page.evaluate(() => (window as unknown as { readCopiedText: () => Promise<string> }).readCopiedText())).toBe(sampleId)
  await expect(value).toBeFocused()
  // The text area of the selection is not in the page after the copy.
  await expect(page.locator("textarea")).toHaveCount(0)
})

test("the keyboard copies a text value: the icon shows for the focus, and the Enter key copies the value", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const first = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 1, offset: 0 })[0]
  await openScreen(page, "/samples")
  await storeColumns(page, "samples", ["f:patientId", "f:sampleId"])
  await openScreen(page, "/samples")
  const aid = copyValue(page, first?.patientId ?? "").first()
  await expect(aid.locator("svg")).toBeHidden()
  // The value of the first column is the next stop of the Tab key after the checkbox of the row.
  await rowBox(page, "samples", first?.sampleId ?? "").focus()
  await page.keyboard.press("Tab")
  await expect(aid).toBeFocused()
  await expect(aid.locator("svg")).toBeVisible()
  await page.evaluate(() => navigator.clipboard.writeText("another text"))
  await page.keyboard.press("Enter")
  await expect(aid.locator("svg")).toHaveAttribute("data-icon", "check")
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first?.patientId)
})

test("in a browser that cannot copy, a press shows the whole value in a dialog, and the value has no check mark", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined })
    Object.defineProperty(document, "execCommand", { value: () => false })
  })
  const sampleId = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 1, offset: 0 })[0]?.sampleId ?? ""
  await openScreen(page, "/samples")
  const shown: string[] = []
  page.on("dialog", (dialog) => {
    shown.push(`${dialog.type()}: ${dialog.defaultValue()}`)
    void dialog.dismiss()
  })
  const value = copyValue(page, sampleId)
  await value.click()
  await expect.poll(() => shown).toEqual([`prompt: ${sampleId}`])
  // The page runs again after the dialog closes, and then draws the icon after the press. The test reads the icon one time: a check mark would return to the icon of a copy after a short time.
  await page.waitForTimeout(500)
  expect(await value.locator("svg").getAttribute("data-icon")).toBe("copy")
  expect(await page.locator("tbody").getByRole("status").filter({ hasText: "Copied" }).count()).toBe(0)
})

test("the icon of a text value of the last column is inside the table, and the table does not scroll for the icon", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openScreen(page, "/samples")
  await storeColumns(page, "samples", ["f:research", "f:patientId", "f:researchId", "f:disease", "f:sampleId"])
  await openScreen(page, "/samples")
  await expect.poll(() => headerTexts(page)).toEqual(["Research", "AID", "Research ID", "Disease", "Sample ID"])
  // The table is wider than its place, so the last column ends at the right edge of the table.
  const scroller = tableScroller(page)
  expect(await scroller.evaluate((part) => part.scrollWidth > part.clientWidth)).toBe(true)
  // An icon outside the table makes the place scroll farther than the table.
  expect(await scroller.evaluate((part) => part.scrollWidth - (part.querySelector("table")?.offsetWidth ?? Number.NaN))).toBe(0)
  await scroller.evaluate((part) => {
    part.scrollLeft = part.scrollWidth
  })
  const value = page.locator("tbody tr").first().getByRole("button").last()
  await value.hover()
  await expect(value.locator("svg")).toBeVisible()
  const right = await value.locator("svg").evaluate((icon) => icon.getBoundingClientRect().right)
  expect(right).toBeLessThanOrEqual(await page.locator("table").evaluate((table) => table.getBoundingClientRect().right))
})

test("the table shows its first row after it gets other rows, and stays at its place after a change of the columns", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/samples")
  const scroller = tableScroller(page)
  const down = async (): Promise<void> => {
    await page.locator("tbody tr").last().scrollIntoViewIfNeeded()
    expect(await scrolledDown(scroller)).toBeGreaterThan(0)
  }

  // The same rows in other columns.
  await down()
  const before = await scrolledDown(scroller)
  await columnBox(page, "Sex").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Sex")
  expect(await scrolledDown(scroller)).toBe(before)

  // The rows in another order. The page of the table is the first page before and after each of the next two changes, so only the change itself tells the table of other rows.
  await choose(page, "Sort by", "Age")
  await expect(page.locator("thead th[aria-sort=ascending]")).toHaveText(/Age/)
  await expect.poll(() => scrolledDown(scroller)).toBe(0)

  // The rows of other conditions.
  await down()
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expectCounts(page, conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] }))
  expect(await scrolledDown(scroller)).toBe(0)

  // The rows of another page.
  await down()
  await pageLink(page, "next", "below").click()
  await expect(currentPage(page)).toHaveText("2")
  await expect.poll(() => scrolledDown(scroller)).toBe(0)
})

test("while a view waits for a result, the counts and the rows of the result before are pale, and the choices of the conditions are not", async ({ page }) => {
  await page.route((url) => url.pathname === "/result/samples" && url.search.includes("v.sex"), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await openScreen(page, "/samples")
  const male = condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true })
  const stale = [
    page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`),
    page.locator("tbody tr").first(),
    pagesNav(page, "above"),
    pagesNav(page, "below"),
    // The count next to a choice.
    male.locator("xpath=following-sibling::span"),
  ]
  const current = [male, page.getByRole("list", { name: "Applied conditions" }), columnBox(page, "Sex")]
  for (const part of stale) expect(await shownOpacity(part)).toBe(1)

  await male.click()
  // The choice and the chip of the condition change at once.
  await expect(male).toBeChecked()
  await expect(page.locator("main")).toHaveAttribute("aria-busy", "true")
  for (const part of stale) await expect.poll(() => shownOpacity(part)).toBe(0.6)
  for (const part of current) expect(await shownOpacity(part)).toBe(1)

  await expectCounts(page, conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] }))
  await expect(page.locator("main")).toHaveAttribute("aria-busy", "false")
  await expect.poll(() => shownOpacity(page.locator("tbody tr").first())).toBe(1)
  await expect.poll(() => shownOpacity(male.locator("xpath=following-sibling::span"))).toBe(1)
})

test("the table of a view is the same after a visit to the other view", async ({ page }) => {
  await openScreen(page, "/patients?p.sort=f%3Aage&p.desc=1&p.size=10")
  const ids = await columnTexts(page, "AID")
  expect(ids).toHaveLength(10)

  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  // The Samples view has its own table: the default order and 30 rows.
  await expect(shownRows(page)).toHaveText(`1–30 / ${count(ALL_SAMPLES)}`)
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)

  await viewLink(page, "Patients").click()
  await expect(shownRows(page)).toHaveText(`1–10 / ${count(ALL_PATIENTS)}`)
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)
  await expect.poll(() => columnTexts(page, "AID")).toEqual(ids)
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

test("a page whose request for the result fails shows a text, and a view without that failure shows the result again", async ({ page }) => {
  // A proxy in front of the web server answers with a page of its own, for example while the web server restarts.
  await page.route((url) => url.pathname === "/result/samples", async (route) => {
    await route.fulfill({ status: 502, contentType: "text/html", body: "<h1>502 Bad Gateway</h1>" })
  })
  await openScreen(page, "/patients")
  await viewLink(page, "Samples").click()
  await expect(page.getByRole("heading", { name: "The view failed to load.", exact: true })).toBeVisible()
  await expect(page.getByText("Try again. If the view fails again, then reset the columns of this view.", { exact: true })).toBeVisible()
  await page.goBack()
  await expectCounts(page, conditions())
})

test("a view that failed is the open view of the bar at the top, and the links of the bar keep the conditions", async ({ page }) => {
  await page.route((url) => url.pathname.startsWith("/result/"), async (route) => {
    await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
  })
  for (const [view, open, other] of [["patients", "Patients", "Samples"], ["samples", "Samples", "Patients"]] as const) {
    await page.goto(`/${view}?v.sex=Male`)
    await expect(page.getByRole("heading", { name: "The view failed to load.", exact: true })).toBeVisible()
    await expect(viewLink(page, open)).toHaveAttribute("aria-current", "page")
    await expect(viewLink(page, other)).not.toHaveAttribute("aria-current")
    await viewLink(page, other).click()
    await expect(page).toHaveURL(new RegExp(`/${other.toLowerCase()}\\?v\\.sex=Male$`))
  }
})

test("after a press on a value makes the URL too long for the web server, the view tells the reason, and the page before has the Conditions pane", async ({ page }) => {
  // The web server refuses a request whose first line and headers have more than 16 KiB. The browser sends a few hundred bytes of headers.
  const query = (length: number): string => `v.disease=${"a".repeat(length)}`
  let accepted = 14_000
  let refused = 17_000
  while (refused - accepted > 20) {
    const middle = Math.floor((accepted + refused) / 2)
    if ((await page.goto(`/patients?${query(middle)}`).catch(() => null))?.status() === 200) accepted = middle
    else refused = middle
  }
  await openScreen(page, `/patients?${query(accepted)}`)
  const research = condition(page, "Research")
  const more = research.getByRole("button", { name: /more$/ })
  if (await more.count() > 0) await more.click()
  let status = 200
  for (let index = 0; index < 9 && status === 200; index++) {
    const [response] = await Promise.all([
      page.waitForResponse((one) => new URL(one.url()).pathname === "/result/patients"),
      research.getByRole("checkbox").nth(index).click(),
    ])
    status = response.status()
    await expect(page.locator("main:not([aria-busy=true])")).toBeAttached()
  }
  expect(status).toBe(431)

  await expect(page.getByText("The conditions have too many values, so the URL is too long for the web server. Go back, and select fewer values.", { exact: true })).toBeVisible()
  // The columns are not the reason, so the view does not offer to remove them, and does not offer the same request again.
  await expect(page.getByRole("button", { name: "Reset the columns" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0)
  await page.getByRole("button", { name: "Go back" }).click()
  await expect(page.getByRole("complementary", { name: "Conditions" })).toBeVisible()
})

test("the address of the result answers a request with a problem with the status of the problem", async ({ page }) => {
  const ofBody = await page.request.post("/result/samples", { data: { columns: "f:sex" } })
  expect(ofBody.status()).toBe(400)
  expect(await ofBody.text()).toBe("The body of the request is not a request for the result of a view.")
  const ofView = await page.request.post("/result/all", { data: { columns: null } })
  expect(ofView.status()).toBe(404)
  expect(await ofView.text()).toBe("The address is not the result of a view.")
})

test("the page of an address without a route shows the status", async ({ page }) => {
  expect((await page.goto("/no-such-path"))?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "404 Not Found", exact: true })).toBeVisible()
})

test("the table has its shadows after a view without a column gets its first column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/samples")
  await storeColumns(page, "samples", [])
  await openScreen(page, "/samples")
  await expect(page.locator("table")).toHaveCount(0)

  await columnBox(page, "Sample ID").click()
  await expect.poll(() => headerTexts(page)).toEqual(["Sample ID"])
  await expect.poll(() => tableScroller(page).evaluate((part) => part.scrollHeight > part.clientHeight)).toBe(true)
  await expect(tableShade(page, "bottom")).toBeVisible()
  await expect(tableShade(page, "top")).toHaveCount(0)
})

test("the view does not scroll after the table reaches its last row", async ({ page }) => {
  for (const path of ["/patients", "/samples"]) {
    await openScreen(page, path)
    const scroller = tableScroller(page)
    await scroller.hover()
    // More turns of the wheel than the table has rows to scroll.
    for (let turn = 0; turn < 12; turn++) await page.mouse.wheel(0, 400)
    await expect.poll(() => scroller.evaluate((part) => part.scrollTop + part.clientHeight >= part.scrollHeight - 1)).toBe(true)
    const main = await page.locator("main").evaluate((element) => ({ scrolled: element.scrollTop, content: element.scrollHeight, height: element.clientHeight }))
    expect(main.scrolled).toBe(0)
    // Nothing of the view is below the place of the view.
    expect(main.content).toBe(main.height)
  }
})

test("a press anywhere in the cell of the checkbox of a row selects the row", async ({ page }) => {
  await openScreen(page, "/patients")
  // A patient with more than one value in a cell has a high row.
  const cell = page.locator("tbody tr").nth(3).locator("td").first()
  const box = await cell.boundingBox()
  expect(box?.height).toBeGreaterThan(40)
  // The lower left corner of the cell, away from the box of the checkbox.
  await cell.click({ position: { x: 3, y: (box?.height ?? 0) - 4 } })
  await expect(page.getByText("1 patient selected", { exact: true })).toBeVisible()
  await expect(cell.getByRole("checkbox")).toBeChecked()
  // The cell of the header selects the rows of the page.
  await page.locator("thead th").first().click({ position: { x: 28, y: 4 } })
  await expect(page.getByText("30 patients selected", { exact: true })).toBeVisible()
})

test("in a low and narrow window, the table keeps rows that a person can press, and the view scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 470 })
  await openScreen(page, "/patients?v.sex=Male")
  const boxes = page.locator("tbody").getByRole("checkbox")
  for (const index of [0, 1, 2]) await boxes.nth(index).click()
  await expect(page.getByText("3 patients selected", { exact: true })).toBeVisible()
  // The line of the selected rows is higher with its buttons, and the table still has a height.
  expect(await tableScroller(page).evaluate((part) => part.clientHeight)).toBeGreaterThan(80)
  const main = await page.locator("main").evaluate((element) => ({ content: element.scrollHeight, height: element.clientHeight }))
  expect(main.content).toBeGreaterThan(main.height)
})
