import { expect, test, type Page } from "@playwright/test"

import { dataTypeNodes } from "../../app/data-files/config"
import { conditions } from "../../app/search/_example"
import { expectedPatientRows, expectedSampleRows } from "../../app/search/_model"
import type { Column, Sort } from "../../app/search/conditions"

import { ALL_COLUMNS, CONFIG, META_FIELDS, SAMPLES, expectExampleData } from "./_data"
import { availabilityTexts, columnBox, columnBoxesOf, columnTexts, columnsPane, headerTexts, openScreen, treeToggle, viewLink } from "./_screen"

/** The key of the local storage that has the columns of the Samples view. */
const SAMPLES_KEY = "media.columns.samples"

const NODES = dataTypeNodes(CONFIG.selector.dataType)

function labelOfDataType(id: string): string {
  return NODES.find((node) => node.id === id)?.label ?? ""
}

/** The header of a column: the label of the field, the label of the data type, or the label of the data type with the name of the meta field. */
function headerOf(column: Column): string {
  if (column.kind === "field") return CONFIG.filter.fields.find((field) => field.id === column.field)?.label ?? ""
  return column.kind === "availability" ? labelOfDataType(column.dataType) : `${labelOfDataType(column.dataType)}: ${column.key}`
}

function headersOf(columns: readonly Column[]): string[] {
  return columns.map(headerOf)
}

const FIELDS = ALL_COLUMNS.filter((column) => column.kind === "field")
const FIRST_OF_SAMPLES = FIELDS
const FIRST_OF_PATIENTS = FIELDS.filter((column) => column.field !== "sampleId")

/** The columns of the data types with the ids, in the order of the columns of a table. */
function columnsOfDataTypes(ids: readonly string[]): Column[] {
  return ALL_COLUMNS.filter((column) => column.kind !== "field" && ids.includes(column.dataType))
}

/** The text of a cell with texts: up to three values in lines, and the number of the other values. */
function textCell(values: readonly string[]): string {
  if (values.length === 0) return "—"
  return [...values.slice(0, 3), ...(values.length > 3 ? [`${String(values.length - 3)} more`] : [])].join("\n")
}

/** Waits until the table has the headers. The table changes after the answer to the request for the result arrives. */
async function expectHeaders(page: Page, headers: readonly string[]): Promise<void> {
  await expect.poll(() => headerTexts(page)).toEqual(headers)
}

function storedColumns(page: Page, key: string): Promise<string | null> {
  return page.evaluate((name) => window.localStorage.getItem(name), key)
}

test.beforeEach(async ({ page }) => {
  await expectExampleData(page)
})

test("the Columns pane has a checkbox for each field, on for the columns of the table, and each view has its own columns", async ({ page }) => {
  await openScreen(page, "/patients")
  const fields = columnsPane(page).getByRole("group", { name: "Fields" })
  expect(await columnBoxesOf(fields)).toEqual(FIELDS.map((column) => ({ name: headerOf(column), state: String(column.field !== "sampleId") })))
  expect(await headerTexts(page)).toEqual(["Matching samples", ...headersOf(FIRST_OF_PATIENTS)])

  await columnBox(page, "Sample ID").click()
  await expect(columnBox(page, "Sample ID")).toHaveAttribute("aria-checked", "true")
  // The column has the place of its field in the config file.
  await expectHeaders(page, ["Matching samples", ...headersOf(FIELDS)])
  const sampleId: Column = { kind: "field", field: "sampleId" }
  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [sampleId], sort: null, limit: 30, offset: 0 })
  expect(await columnTexts(page, "Sample ID")).toEqual(rows.map((row) => textCell(row.cells[0] as string[])))
  // The columns are not a part of the URL.
  expect(new URL(page.url()).search).toBe("")

  // The Samples view has its own columns.
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await columnBox(page, "Sex").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex"))

  await viewLink(page, "Patients").click()
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
  await expectHeaders(page, ["Matching samples", ...headersOf(FIELDS)])
  await expect(columnBox(page, "Sex")).toHaveAttribute("aria-checked", "true")

  // The button returns to the default columns of the open view, and keeps the columns of the other view.
  await columnsPane(page).getByRole("button", { name: "Reset the columns" }).click()
  await expectHeaders(page, ["Matching samples", ...headersOf(FIRST_OF_PATIENTS)])
  await viewLink(page, "Samples").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex"))
})

test("a press on the checkbox of a field removes the column, the columns stay after the page opens again, and a button returns to the default columns", async ({ page }) => {
  const shown = headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "AID" && header !== "Research ID")
  await openScreen(page, "/samples")
  await expect(columnsPane(page).getByRole("button", { name: "Reset the columns" })).toHaveCount(0)
  expect(await storedColumns(page, SAMPLES_KEY)).toBeNull()

  await columnBox(page, "AID").click()
  await columnBox(page, "Research ID").click()
  await expectHeaders(page, shown)
  expect(JSON.parse(await storedColumns(page, SAMPLES_KEY) ?? "null")).toEqual(["f:research", "f:sex", "f:age", "f:diseaseCategory", "f:disease", "f:sampleId", "f:samplingDate"])

  await openScreen(page, "/samples")
  expect(await headerTexts(page)).toEqual(shown)
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "false")
  await expect(columnBox(page, "Research")).toHaveAttribute("aria-checked", "true")

  await columnsPane(page).getByRole("button", { name: "Reset the columns" }).click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "true")
  await expect(columnsPane(page).getByRole("button", { name: "Reset the columns" })).toHaveCount(0)
  // Without stored columns, the view of a config file with another field shows the other field.
  expect(await storedColumns(page, SAMPLES_KEY)).toBeNull()
})

test("the tree of the data types opens down to the columns of a data type, and a column shows the data availability or the values of a meta field", async ({ page }) => {
  const available: Column = { kind: "availability", dataType: "skinImage" }
  const region: Column = { kind: "meta", dataType: "skinImage", key: "Body Region" }
  const rows = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [available, region], sort: null, limit: 30, offset: 0 })
  // Some samples of the first page have a skin image, and the other samples have none.
  expect(new Set(rows.map((row) => row.cells[0]))).toEqual(new Set([true, false]))

  await openScreen(page, "/samples")
  const pane = columnsPane(page)
  const tree = pane.getByRole("group", { name: "Data types" })
  // Every item is closed at first, so only the items at the top are in sight.
  expect(await columnBoxesOf(tree)).toEqual(CONFIG.selector.dataType.map((node) => ({ name: `All columns of ${node.label}`, state: "false" })))
  await expect(treeToggle(page, "Skin image")).toHaveCount(0)

  await treeToggle(page, "Category A").click()
  await expect(treeToggle(page, "Category A")).toHaveAttribute("aria-expanded", "true")
  await expect(columnBox(page, "Skin image: Data availability")).toHaveCount(0)
  await treeToggle(page, "Skin image").click()
  const names = ["Data availability", ...(META_FIELDS.find((item) => item.dataType === "skinImage")?.keys ?? [])]
  expect(names).toHaveLength(4)
  expect((await columnBoxesOf(tree)).filter((box) => box.name.startsWith("Skin image: "))).toEqual(names.map((name) => ({ name: `Skin image: ${name}`, state: "false" })))

  await columnBox(page, "Skin image: Data availability").click()
  await columnBox(page, "Skin image: Body Region").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), "Skin image", "Skin image: Body Region"])
  expect(await availabilityTexts(page, "Skin image")).toEqual(rows.map((row) => row.cells[0]))
  expect(await columnTexts(page, "Skin image: Body Region")).toEqual(rows.map((row) => textCell(row.cells[1] as string[])))
  // A press on the name of an item closes the item, and does not change the columns.
  await treeToggle(page, "Skin image").click()
  await expect(columnBox(page, "Skin image: Data availability")).toHaveCount(0)
  await expect(columnBox(page, "All columns of Skin image")).toHaveAttribute("aria-checked", "mixed")
  expect(await headerTexts(page)).toContain("Skin image: Body Region")
})

test("the checkbox of a group shows every column of its data types, is mixed with a part of the columns, and removes every column after it is on", async ({ page }) => {
  const group = columnsOfDataTypes(["RNAseq", "medicationData"])
  expect(headersOf(group)).toEqual(["RNA-seq", "RNA-seq: File Path", "RNA-seq: Library Prep", "処方 (Medication data)", "処方 (Medication data): File Path"])
  const row = (name: string) => columnsPane(page).locator("li > div").filter({ has: page.getByRole("button", { name, exact: true }) })

  await openScreen(page, "/samples")
  const box = columnBox(page, "All columns of Category B")
  await expect(box).toHaveAttribute("aria-checked", "false")
  await expect(row("Category B")).toContainText("0 of 5")

  await box.click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group)])
  await expect(box).toHaveAttribute("aria-checked", "true")
  await expect(row("Category B")).toContainText("5 of 5")
  // The press on the checkbox does not open the group.
  await expect(treeToggle(page, "Category B")).toHaveAttribute("aria-expanded", "false")

  await treeToggle(page, "Category B").click()
  await expect(columnBox(page, "All columns of RNA-seq")).toHaveAttribute("aria-checked", "true")
  await treeToggle(page, "RNA-seq").click()
  await columnBox(page, "RNA-seq: Library Prep").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group).filter((header) => header !== "RNA-seq: Library Prep")])
  await expect(box).toHaveAttribute("aria-checked", "mixed")
  await expect(columnBox(page, "All columns of RNA-seq")).toHaveAttribute("aria-checked", "mixed")
  await expect(columnBox(page, "All columns of 処方 (Medication data)")).toHaveAttribute("aria-checked", "true")
  await expect(row("Category B")).toContainText("4 of 5")
  await expect(row("RNA-seq")).toContainText("2 of 3")

  // A press on a mixed checkbox shows every column.
  await box.click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group)])
  await expect(box).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "RNA-seq: Library Prep")).toHaveAttribute("aria-checked", "true")

  await box.click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect(box).toHaveAttribute("aria-checked", "false")
  await expect(columnBox(page, "All columns of RNA-seq")).toHaveAttribute("aria-checked", "false")
  // The table has the default columns again, so the browser stores no columns.
  expect(await storedColumns(page, SAMPLES_KEY)).toBeNull()
})

test("the checkbox of a group in a group changes the columns of its data types, and the outer group is mixed", async ({ page }) => {
  const inner = columnsOfDataTypes(["clinicalLabData", "cytokine", "nerveImaging"])
  const outer = columnsOfDataTypes(["genome", "histology", "clinicalLabData", "cytokine", "nerveImaging"])
  expect(inner.length).toBeLessThan(outer.length)

  await openScreen(page, "/patients")
  await treeToggle(page, "Category C").click()
  await columnBox(page, "All columns of Child category D").click()
  await expectHeaders(page, ["Matching samples", ...headersOf(FIRST_OF_PATIENTS), ...headersOf(inner)])
  await expect(columnBox(page, "All columns of Category C")).toHaveAttribute("aria-checked", "mixed")
  await expect(columnBox(page, "All columns of Child category D")).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "All columns of Genome")).toHaveAttribute("aria-checked", "false")

  await columnBox(page, "All columns of Category C").click()
  await expectHeaders(page, ["Matching samples", ...headersOf(FIRST_OF_PATIENTS), ...headersOf(outer)])
  await expect(columnBox(page, "All columns of Genome")).toHaveAttribute("aria-checked", "true")
})

test("an item with a part of its columns in the table is open when the view opens, and every other item is closed", async ({ page }) => {
  await openScreen(page, "/samples")
  await page.evaluate((key) => {
    window.localStorage.setItem(key, JSON.stringify(["f:sex", "a:RNAseq", "a:medicationData", "m:[\"medicationData\",\"File Path\"]", "a:skinImage"]))
  }, SAMPLES_KEY)
  await openScreen(page, "/samples")
  expect(await headerTexts(page)).toEqual(["Sex", "Skin image", "RNA-seq", "処方 (Medication data)", "処方 (Medication data): File Path"])
  const toggles = await columnsPane(page).locator("button[aria-expanded]").evaluateAll((buttons) => buttons.map((button) => [button.getAttribute("title"), button.getAttribute("aria-expanded")]))
  expect(toggles).toEqual([
    ["Category A", "true"],
    ["Skin image", "true"],
    ["Microbiome", "false"],
    ["Cutometer", "false"],
    ["Category B", "true"],
    ["RNA-seq", "true"],
    // Every column of this data type is in the table, so the checkbox tells the columns.
    ["処方 (Medication data)", "false"],
    ["Category C", "false"],
  ])
})

test("the table has the default order from the first page after the column of its sort order leaves the table", async ({ page }) => {
  const byAge: Sort = { by: { kind: "field", field: "age" }, descending: true }
  const ids = (sort: Sort | null, offset: number): string[] => expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort, limit: 30, offset }).map((sample) => sample.sampleId)
  await openScreen(page, "/samples?s.sort=f%3Aage&s.desc=1&s.page=2")
  expect(await columnTexts(page, "Sample ID")).toEqual(ids(byAge, 30))
  const steps = await page.evaluate(() => window.history.length)

  // Another column leaves the table, and the table keeps its order and its page.
  await columnBox(page, "Sex").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex"))
  expect(new URL(page.url()).search).toBe("?s.sort=f%3Aage&s.desc=1&s.page=2")
  expect(await columnTexts(page, "Sample ID")).toEqual(ids(byAge, 30))
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)

  await columnBox(page, "Age").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex" && header !== "Age"))
  await expect(page).toHaveURL(/\/samples$/)
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)
  expect(await columnTexts(page, "Sample ID")).toEqual(ids(null, 0))
  // A change of the columns is not a step of the history of the browser, also if the sort order changes.
  expect(await page.evaluate(() => window.history.length)).toBe(steps)
})

test("the view ignores a stored column that the data do not have, and shows the default columns for a text that the app did not store", async ({ page }) => {
  await openScreen(page, "/samples")
  await page.evaluate((key) => {
    window.localStorage.setItem(key, JSON.stringify(["a:genome", "f:height", "a:noSuchDataType", "m:[\"genome\",\"No such meta field\"]", "f:sex", "n"]))
  }, SAMPLES_KEY)
  const [response] = await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === "/result/samples"),
    openScreen(page, "/samples"),
  ])
  expect(response.status()).toBe(200)
  expect(await headerTexts(page)).toEqual(["Sex", "Genome"])
  await expect(columnBox(page, "Sex")).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "Age")).toHaveAttribute("aria-checked", "false")

  // The next change stores only the columns of the table.
  await columnBox(page, "Age").click()
  await expectHeaders(page, ["Sex", "Age", "Genome"])
  expect(JSON.parse(await storedColumns(page, SAMPLES_KEY) ?? "null")).toEqual(["f:sex", "f:age", "a:genome"])

  await page.evaluate((key) => {
    window.localStorage.setItem(key, "sex,age")
  }, SAMPLES_KEY)
  await openScreen(page, "/samples")
  expect(await headerTexts(page)).toEqual(headersOf(FIRST_OF_SAMPLES))
})

test("the Samples view without a column tells where to choose a column, and the Patients view keeps the number of matching samples", async ({ page }) => {
  await openScreen(page, "/samples")
  await page.evaluate(() => {
    window.localStorage.setItem("media.columns.samples", "[]")
    window.localStorage.setItem("media.columns.patients", "[]")
  })
  await openScreen(page, "/samples")
  await expect(page.getByText("The table has no column. Choose a column in the Columns pane.")).toBeVisible()
  await expect(page.locator("table")).toHaveCount(0)
  await columnBox(page, "Sample ID").click()
  await expectHeaders(page, ["Sample ID"])

  await viewLink(page, "Patients").click()
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
  await expectHeaders(page, ["Matching samples"])
  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 30, offset: 0 })
  expect(await columnTexts(page, "Matching samples")).toEqual(rows.map((one) => `${String(one.matchingSamples)} of ${String(one.samples)}`))
})

test("a change of the columns in another tab changes the columns of an open view", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male")
  const other = await page.context().newPage()
  await openScreen(other, "/samples")
  await columnBox(other, "AID").click()
  await expectHeaders(other, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "AID"))

  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "AID"))
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "false")
  // The first tab keeps its own conditions.
  expect(new URL(page.url()).search).toBe("?v.sex=Male")
  await other.close()
})

test("the browser sends the columns in the body of the request for the result, and not in a URL", async ({ page }) => {
  await openScreen(page, "/patients?v.sex=Male")
  await treeToggle(page, "Category A").click()
  await treeToggle(page, "Skin image").click()
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/result/patients"),
    columnBox(page, "Skin image: 撮影 部位/左右").click(),
  ])
  expect(request.method()).toBe("POST")
  expect(request.postDataJSON()).toEqual({
    columns: ["f:research", "f:patientId", "f:researchId", "f:sex", "f:age", "f:diseaseCategory", "f:disease", "f:samplingDate", "m:[\"skinImage\",\"撮影 部位/左右\"]"],
  })
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?v.sex=Male")
  await expectHeaders(page, ["Matching samples", ...headersOf(FIRST_OF_PATIENTS), "Skin image: 撮影 部位/左右"])
  expect(new URL(page.url()).search).toBe("?v.sex=Male")
})

test("the columns do not change, and the pane shows a message, if the browser does not store the columns", async ({ page }) => {
  // A full storage refuses a write.
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
    }
  })
  await openScreen(page, "/samples")
  await expect(columnsPane(page).getByRole("alert")).toHaveCount(0)
  await columnBox(page, "AID").click()
  await expect(columnsPane(page).getByRole("alert")).toHaveText("The browser did not store the columns, so the columns did not change.")
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "true")
  expect(await headerTexts(page)).toEqual(headersOf(FIRST_OF_SAMPLES))
})
