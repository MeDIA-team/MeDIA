import { expect, test, type Locator, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedPatientRows, expectedSampleRows } from "../../app/search/_model"
import type { Column, Sort } from "../../app/search/conditions"

import { ALL_COLUMNS, CONFIG, META_FIELDS, SAMPLES, cellText, headerOf, headersOf } from "./_data"
import { availabilityTexts, columnBox, columnBoxesOf, columnTexts, columnsPane, columnsSection, headerLabel, headerTexts, openScreen, storeColumns, tableScroller, treeButton, treeToggle, viewLink } from "./_screen"

/** The key of the local storage that has the columns of the Samples view. */
const SAMPLES_KEY = "media.columns.samples"

const FIELDS = ALL_COLUMNS.filter((column) => column.kind === "field")
const FIRST_OF_SAMPLES = FIELDS
const FIRST_OF_PATIENTS = FIELDS.filter((column) => column.field !== "sampleId")

const AVAILABILITY = "Data availability"
const META = "Meta fields"

/** The columns of one kind of the data types with the ids, in the order of the columns of a table. */
function columnsOfDataTypes(kind: "availability" | "meta", ids: readonly string[]): Column[] {
  return ALL_COLUMNS.filter((column) => column.kind === kind && ids.includes(column.dataType))
}

/** The row of an item of a tree of the Columns pane: the checkbox, the name, and the count of the item. */
function treeRow(page: Page, section: string, name: string) {
  return columnsSection(page, section).locator("li > div").filter({ has: page.getByRole("button", { name, exact: true }) })
}

/** Waits until the table has the headers. The table changes after the answer to the request for the result arrives. */
async function expectHeaders(page: Page, headers: readonly string[]): Promise<void> {
  await expect.poll(() => headerTexts(page)).toEqual(headers)
}

function storedColumns(page: Page, key: string): Promise<string | null> {
  return page.evaluate((name) => window.localStorage.getItem(name), key)
}

test("the Columns pane has a checkbox for each field, on for the columns of the table, and each view has its own columns", async ({ page }) => {
  await openScreen(page, "/patients")
  const fields = columnsSection(page, "Fields")
  await expect.poll(() => columnBoxesOf(fields)).toEqual(FIELDS.map((column) => ({ name: headerOf(column), state: String(column.field !== "sampleId") })))
  await expect.poll(() => headerTexts(page)).toEqual(["Samples", ...headersOf(FIRST_OF_PATIENTS)])

  await columnBox(page, "Sample ID").click()
  await expect(columnBox(page, "Sample ID")).toHaveAttribute("aria-checked", "true")
  // The column has the place of its field in the config file.
  await expectHeaders(page, ["Samples", ...headersOf(FIELDS)])
  const sampleId: Column = { kind: "field", field: "sampleId" }
  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [sampleId], sort: null, limit: 30, offset: 0 })
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(rows.map((row) => cellText(sampleId, row.cells[0] ?? [])))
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
  await expectHeaders(page, ["Samples", ...headersOf(FIELDS)])
  await expect(columnBox(page, "Sex")).toHaveAttribute("aria-checked", "true")

  // The button returns to the default columns of the open view, and keeps the columns of the other view.
  await columnsPane(page).getByRole("button", { name: "Reset the columns" }).click()
  await expectHeaders(page, ["Samples", ...headersOf(FIRST_OF_PATIENTS)])
  await viewLink(page, "Samples").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex"))
})

test("a press on the checkbox of a field removes the column, the columns stay after the page opens again, and a button returns to the default columns", async ({ page }) => {
  const shown = headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "AID" && header !== "Research ID")
  await openScreen(page, "/samples")
  await expect(columnsPane(page).getByRole("button", { name: "Reset the columns" })).toHaveCount(0)
  await expect.poll(() => storedColumns(page, SAMPLES_KEY)).toBeNull()

  await columnBox(page, "AID").click()
  await columnBox(page, "Research ID").click()
  await expectHeaders(page, shown)
  expect(JSON.parse(await storedColumns(page, SAMPLES_KEY) ?? "null")).toEqual(["f:research", "f:sex", "f:age", "f:diseaseCategory", "f:disease", "f:sampleId", "f:samplingDate"])

  await openScreen(page, "/samples")
  await expect.poll(() => headerTexts(page)).toEqual(shown)
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "false")
  await expect(columnBox(page, "Research")).toHaveAttribute("aria-checked", "true")

  await columnsPane(page).getByRole("button", { name: "Reset the columns" }).click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "true")
  await expect(columnsPane(page).getByRole("button", { name: "Reset the columns" })).toHaveCount(0)
  // Without stored columns, the view of a config file with another field shows the other field.
  await expect.poll(() => storedColumns(page, SAMPLES_KEY)).toBeNull()
})

test("the tree of the data availability has a checkbox for each data type, and the column shows whether each row has the data", async ({ page }) => {
  const available: Column = { kind: "availability", dataType: "skinImage" }
  const rows = expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [available], sort: null, limit: 30, offset: 0 })
  // Some samples of the first page have a skin image, and the other samples have none.
  expect(new Set(rows.map((row) => row.cells[0]))).toEqual(new Set([true, false]))

  await openScreen(page, "/samples")
  const tree = columnsSection(page, AVAILABILITY)
  // Every group is closed at first, so only the groups are in sight.
  await expect.poll(() => columnBoxesOf(tree)).toEqual(CONFIG.selector.dataType.map((node) => ({ name: `Data availability of ${node.label}`, state: "false" })))
  await expect(columnBox(page, "Skin image: Data availability")).toHaveCount(0)

  await treeToggle(page, AVAILABILITY, "Category A").click()
  await expect(treeToggle(page, AVAILABILITY, "Category A")).toHaveAttribute("aria-expanded", "true")
  // The other tree stays closed.
  await expect(treeToggle(page, META, "Category A")).toHaveAttribute("aria-expanded", "false")
  await expect.poll(async () => (await columnBoxesOf(tree)).slice(0, 4)).toEqual([
    { name: "Data availability of Category A", state: "false" },
    { name: "Skin image: Data availability", state: "false" },
    { name: "Microbiome: Data availability", state: "false" },
    { name: "Cutometer: Data availability", state: "false" },
  ])

  await columnBox(page, "Skin image: Data availability").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), "Skin image"])
  await expect.poll(() => availabilityTexts(page, "Skin image")).toEqual(rows.map((row) => row.cells[0]))
  await expect(columnBox(page, "Data availability of Category A")).toHaveAttribute("aria-checked", "mixed")

  // A press on the name of a group closes the group as a press on the mark, and does not change the columns.
  await tree.getByText("Category A", { exact: true }).click()
  await expect(treeToggle(page, AVAILABILITY, "Category A")).toHaveAttribute("aria-expanded", "false")
  await expect(columnBox(page, "Skin image: Data availability")).toHaveCount(0)
  await expect(columnBox(page, "Data availability of Category A")).toHaveAttribute("aria-checked", "mixed")
  await expect.poll(() => headerTexts(page)).toEqual([...headersOf(FIRST_OF_SAMPLES), "Skin image"])
})

test("the tree of the meta fields opens down to the meta fields of a data type, and the column shows the values of the rows", async ({ page }) => {
  const region: Column = { kind: "meta", dataType: "skinImage", key: "Body Region" }
  const rows = expectedSampleRows(CONFIG, SAMPLES, conditions({ dataTypes: { ids: ["skinImage"], mode: "sample" } }), { columns: [region], sort: null, limit: 30, offset: 0 })
  expect(rows.some((row) => (row.cells[0] as string[]).length > 0)).toBe(true)

  await openScreen(page, "/samples?dt=skinImage")
  const tree = columnsSection(page, META)
  await expect.poll(() => columnBoxesOf(tree)).toEqual(CONFIG.selector.dataType.map((node) => ({ name: `Meta fields of ${node.label}`, state: "false" })))

  await treeToggle(page, META, "Category A").click()
  await expect(columnBox(page, "Skin image: Body Region")).toHaveCount(0)
  await treeToggle(page, META, "Skin image").click()
  const names = META_FIELDS.find((item) => item.dataType === "skinImage")?.keys ?? []
  expect(names).toHaveLength(3)
  await expect.poll(async () => (await columnBoxesOf(tree)).filter((box) => box.name.startsWith("Skin image: "))).toEqual(names.map((name) => ({ name: `Skin image: ${name}`, state: "false" })))

  await columnBox(page, "Skin image: Body Region").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), "Skin image: Body Region"])
  await expect.poll(() => columnTexts(page, "Skin image: Body Region")).toEqual(rows.map((row) => cellText(region, row.cells[0] ?? [])))
  await expect(columnBox(page, "Meta fields of Skin image")).toHaveAttribute("aria-checked", "mixed")
  await expect(columnBox(page, "Meta fields of Category A")).toHaveAttribute("aria-checked", "mixed")
  // A meta field does not change the tree of the data availability.
  await expect(columnBox(page, "Data availability of Category A")).toHaveAttribute("aria-checked", "false")
})

test("the checkbox of a group shows the data availability of every data type of the group and no meta field, is mixed with a part, and removes the columns after it is on", async ({ page }) => {
  const group = columnsOfDataTypes("availability", ["RNAseq", "medicationData"])
  expect(headersOf(group)).toEqual(["RNA-seq", "処方 (Medication data)"])

  await openScreen(page, "/samples")
  const box = columnBox(page, "Data availability of Category B")
  await expect(box).toHaveAttribute("aria-checked", "false")
  await expect(treeRow(page, AVAILABILITY, "Category B")).toContainText("0 of 2")

  await box.click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group)])
  await expect(box).toHaveAttribute("aria-checked", "true")
  await expect(treeRow(page, AVAILABILITY, "Category B")).toContainText("2 of 2")
  // The press on the checkbox does not open the group, and does not change the tree of the meta fields.
  await expect(treeToggle(page, AVAILABILITY, "Category B")).toHaveAttribute("aria-expanded", "false")
  await expect(columnBox(page, "Meta fields of Category B")).toHaveAttribute("aria-checked", "false")

  await treeToggle(page, AVAILABILITY, "Category B").click()
  await columnBox(page, "RNA-seq: Data availability").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), "処方 (Medication data)"])
  await expect(box).toHaveAttribute("aria-checked", "mixed")
  await expect(treeRow(page, AVAILABILITY, "Category B")).toContainText("1 of 2")

  // A press on a mixed checkbox shows every column.
  await box.click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group)])
  await expect(box).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "RNA-seq: Data availability")).toHaveAttribute("aria-checked", "true")

  await box.click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect(box).toHaveAttribute("aria-checked", "false")
  await expect(columnBox(page, "RNA-seq: Data availability")).toHaveAttribute("aria-checked", "false")
  // The table has the default columns again, so the browser stores no columns.
  await expect.poll(() => storedColumns(page, SAMPLES_KEY)).toBeNull()
})

test("the checkbox of a data type shows every meta field of the data type, and the checkbox of a group shows the meta fields of its data types", async ({ page }) => {
  const dataType = columnsOfDataTypes("meta", ["RNAseq"])
  const group = columnsOfDataTypes("meta", ["RNAseq", "medicationData"])
  expect(headersOf(group)).toEqual(["RNA-seq: File Path", "RNA-seq: Library Prep", "処方 (Medication data): File Path"])

  await openScreen(page, "/samples")
  await treeToggle(page, META, "Category B").click()
  await columnBox(page, "Meta fields of RNA-seq").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(dataType)])
  await expect(columnBox(page, "Meta fields of RNA-seq")).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "Meta fields of Category B")).toHaveAttribute("aria-checked", "mixed")
  await expect(treeRow(page, META, "RNA-seq")).toContainText("2 of 2")
  await expect(treeRow(page, META, "Category B")).toContainText("2 of 3")
  // The press on the checkbox does not open the data type.
  await expect(treeToggle(page, META, "RNA-seq")).toHaveAttribute("aria-expanded", "false")

  await columnBox(page, "Meta fields of Category B").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(group)])
  await expect(columnBox(page, "Meta fields of Category B")).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "Meta fields of 処方 (Medication data)")).toHaveAttribute("aria-checked", "true")
  // The meta fields do not change the tree of the data availability.
  await expect(columnBox(page, "Data availability of Category B")).toHaveAttribute("aria-checked", "false")

  await columnBox(page, "Meta fields of Category B").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect(columnBox(page, "Meta fields of RNA-seq")).toHaveAttribute("aria-checked", "false")
})

test("the checkbox of a group in a group changes the columns of its data types, and the outer group is mixed", async ({ page }) => {
  const inner = columnsOfDataTypes("availability", ["clinicalLabData", "cytokine", "nerveImaging"])
  const outer = columnsOfDataTypes("availability", ["genome", "histology", "clinicalLabData", "cytokine", "nerveImaging"])
  expect(inner).toHaveLength(3)
  expect(outer).toHaveLength(5)

  await openScreen(page, "/patients")
  await treeToggle(page, AVAILABILITY, "Category C").click()
  await columnBox(page, "Data availability of Child category D").click()
  await expectHeaders(page, ["Samples", ...headersOf(FIRST_OF_PATIENTS), ...headersOf(inner)])
  await expect(columnBox(page, "Data availability of Category C")).toHaveAttribute("aria-checked", "mixed")
  await expect(columnBox(page, "Data availability of Child category D")).toHaveAttribute("aria-checked", "true")
  await expect(columnBox(page, "Genome: Data availability")).toHaveAttribute("aria-checked", "false")

  await columnBox(page, "Data availability of Category C").click()
  await expectHeaders(page, ["Samples", ...headersOf(FIRST_OF_PATIENTS), ...headersOf(outer)])
  await expect(columnBox(page, "Genome: Data availability")).toHaveAttribute("aria-checked", "true")
})

test("an item with a part of its columns in the table is open when the view opens, and every other item is closed", async ({ page }) => {
  await openScreen(page, "/samples")
  await page.evaluate((key) => {
    window.localStorage.setItem(key, JSON.stringify(["f:sex", "a:RNAseq", "a:medicationData", "m:[\"medicationData\",\"File Path\"]", "a:skinImage"]))
  }, SAMPLES_KEY)
  await openScreen(page, "/samples")
  // A table has the columns of a data type next to each other: the data availability, and then the meta fields.
  await expect.poll(() => headerTexts(page)).toEqual(["Sex", "Skin image", "RNA-seq", "処方 (Medication data)", "処方 (Medication data): File Path"])
  const toggles = (section: string) => columnsSection(page, section).locator("button[aria-expanded]").evaluateAll((buttons) => buttons.map((button) => [button.getAttribute("aria-label"), button.getAttribute("aria-expanded")]))
  await expect.poll(() => toggles(AVAILABILITY)).toEqual([
    ["Category A", "true"],
    // Every data type of this group is in the table, so the checkbox of the group tells the columns.
    ["Category B", "false"],
    ["Category C", "false"],
  ])
  await expect.poll(() => toggles(META)).toEqual([
    ["Category A", "false"],
    ["Category B", "true"],
    ["RNA-seq", "false"],
    ["処方 (Medication data)", "false"],
    ["Category C", "false"],
  ])
})

test("the buttons in the line of the name of a tree of the Columns pane open and close every item of the tree, at every level, and do not change the other tree", async ({ page }) => {
  type Nodes = typeof CONFIG.selector.dataType
  // The names of the checkboxes of the open tree of the data availability, in the order of the tree.
  const availabilityNames = (nodes: Nodes): string[] => nodes.flatMap((node) => (node.child === undefined ? [`${node.label}: Data availability`] : [`Data availability of ${node.label}`, ...availabilityNames(node.child)]))
  // The names of the checkboxes of the open tree of the meta fields: only the items with a meta field.
  const metaNames = (nodes: Nodes): string[] => nodes.flatMap((node) => {
    if (node.child === undefined) {
      const keys = META_FIELDS.find((item) => item.dataType === node.id)?.keys ?? []
      return keys.length === 0 ? [] : [`Meta fields of ${node.label}`, ...keys.map((key) => `${node.label}: ${key}`)]
    }
    const below = metaNames(node.child)
    return below.length === 0 ? [] : [`Meta fields of ${node.label}`, ...below]
  })
  const names = async (section: string): Promise<string[]> => (await columnBoxesOf(columnsSection(page, section))).map((box) => box.name)
  const groups = CONFIG.selector.dataType.map((node) => node.label)
  const [allAvailability, allMeta] = [availabilityNames(CONFIG.selector.dataType), metaNames(CONFIG.selector.dataType)]
  // The trees have a group in a group, and a meta field is at the third level or deeper.
  expect(allAvailability.length).toBeGreaterThan(groups.length + 5)
  expect(allMeta.length).toBeGreaterThan(allAvailability.length)

  await openScreen(page, "/samples")
  await expect.poll(() => names(AVAILABILITY)).toEqual(groups.map((label) => `Data availability of ${label}`))

  await treeButton(page, AVAILABILITY, "Open").click()
  await expect.poll(() => names(AVAILABILITY)).toEqual(allAvailability)
  // The tree of the meta fields stays closed.
  await expect.poll(() => names(META)).toEqual(groups.map((label) => `Meta fields of ${label}`))

  await treeButton(page, META, "Open").click()
  await expect.poll(() => names(META)).toEqual(allMeta)
  await expect.poll(() => names(AVAILABILITY)).toEqual(allAvailability)

  // A person still closes one item, and the button opens the item again with the items below it.
  await treeToggle(page, META, "Category A").click()
  await expect.poll(async () => (await names(META)).length).toBeLessThan(allMeta.length)
  await treeButton(page, META, "Open").click()
  await expect.poll(() => names(META)).toEqual(allMeta)

  await treeButton(page, META, "Close").click()
  await expect.poll(() => names(META)).toEqual(groups.map((label) => `Meta fields of ${label}`))
  await expect.poll(() => names(AVAILABILITY)).toEqual(allAvailability)
  // An item that a person opens after the button closed every item has its items closed.
  await treeToggle(page, META, "Category A").click()
  await expect(treeToggle(page, META, "Category A")).toHaveAttribute("aria-expanded", "true")
  const inCategoryA = CONFIG.selector.dataType[0]?.child ?? []
  await expect.poll(() => names(META)).toEqual([`Meta fields of ${groups[0] ?? ""}`, ...inCategoryA.filter((node) => metaNames([node]).length > 0).map((node) => `Meta fields of ${node.label}`), ...groups.slice(1).map((label) => `Meta fields of ${label}`)])

  await treeButton(page, AVAILABILITY, "Close").click()
  await expect.poll(() => names(AVAILABILITY)).toEqual(groups.map((label) => `Data availability of ${label}`))
  // The buttons do not change the columns of the table.
  expect(await page.evaluate((key) => window.localStorage.getItem(key), SAMPLES_KEY)).toBeNull()
})

test("the header of a data availability column has a short label on one line, and a long label on more lines, in a table that is wider than its place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openScreen(page, "/samples")
  await storeColumns(page, "samples", [...FIELDS.map((column) => `f:${column.field}`), "a:skinImage", "a:RNAseq", "a:medicationData"])
  await openScreen(page, "/samples")
  await expect.poll(() => headerTexts(page)).toEqual([...headersOf(FIELDS), "Skin image", "RNA-seq", "処方 (Medication data)"])
  expect(await tableScroller(page).evaluate((part) => part.scrollWidth > part.clientWidth)).toBe(true)

  const sizeOf = async (name: string) => await headerLabel(page, name).boundingBox() ?? { width: 0, height: 0 }
  const line = (await sizeOf("Sex")).height
  expect(line).toBeGreaterThan(0)
  // A label with a hyphen and a label with a space are shorter than the width of a header, and stay on one line.
  expect((await sizeOf("RNA-seq")).height).toBeLessThan(line * 1.5)
  expect((await sizeOf("Skin image")).height).toBeLessThan(line * 1.5)
  expect((await sizeOf("処方 (Medication data)")).height).toBeGreaterThan(line * 1.5)
})

test("the table has the default order from the first page after the column of its sort order leaves the table", async ({ page }) => {
  const byAge: Sort = { by: { kind: "field", field: "age" }, descending: true }
  const ids = (sort: Sort | null, offset: number): string[] => expectedSampleRows(CONFIG, SAMPLES, conditions(), { columns: [], sort, limit: 30, offset }).map((sample) => sample.sampleId)
  await openScreen(page, "/samples?s.sort=f%3Aage&s.desc=1&s.page=2")
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(ids(byAge, 30))
  const steps = await page.evaluate(() => window.history.length)

  // Another column leaves the table, and the table keeps its order and its page.
  await columnBox(page, "Sex").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex"))
  expect(new URL(page.url()).search).toBe("?s.sort=f%3Aage&s.desc=1&s.page=2")
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(ids(byAge, 30))
  await expect(page.locator("th[aria-sort=descending]")).toHaveText(/Age/)

  await columnBox(page, "Age").click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES).filter((header) => header !== "Sex" && header !== "Age"))
  await expect(page).toHaveURL(/\/samples$/)
  await expect(page.locator("th[aria-sort]")).toHaveCount(0)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(ids(null, 0))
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
  await expect.poll(() => headerTexts(page)).toEqual(["Sex", "Genome"])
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
  await expect.poll(() => headerTexts(page)).toEqual(headersOf(FIRST_OF_SAMPLES))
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
  await expectHeaders(page, ["Samples"])
  const rows = expectedPatientRows(CONFIG, SAMPLES, conditions(), { columns: [], sort: null, limit: 30, offset: 0 })
  await expect.poll(() => columnTexts(page, "Samples")).toEqual(rows.map((one) => `${String(one.matchingSamples)} of ${String(one.samples)}`))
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
  await treeToggle(page, META, "Category A").click()
  await treeToggle(page, META, "Skin image").click()
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/result/patients"),
    columnBox(page, "Skin image: 撮影 部位/左右").click(),
  ])
  expect(request.method()).toBe("POST")
  expect(request.postDataJSON()).toEqual({
    columns: ["f:research", "f:patientId", "f:researchId", "f:sex", "f:age", "f:diseaseCategory", "f:disease", "f:samplingDate", "m:[\"skinImage\",\"撮影 部位/左右\"]"],
    // The Patients view does not have the condition on the selected patients, so the request has no ids.
    selectedPatients: [],
    selectedRows: [],
  })
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?v.sex=Male")
  await expectHeaders(page, ["Samples", ...headersOf(FIRST_OF_PATIENTS), "Skin image: 撮影 部位/左右"])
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
  await expect(columnsPane(page).getByRole("alert")).toHaveText("The browser did not store the columns, so the columns did not change. Allow this site to store data in the browser, or choose fewer columns.")
  await expect(columnBox(page, "AID")).toHaveAttribute("aria-checked", "true")
  await expect.poll(() => headerTexts(page)).toEqual(headersOf(FIRST_OF_SAMPLES))
})

test("after the request for the result fails for the chosen columns, the view has the button that returns to the default columns, also after the page opens again", async ({ page }) => {
  // The web server fails for a request with a data availability column.
  await page.route("**/result/samples*", async (route) => {
    const { columns } = route.request().postDataJSON() as { columns: string[] | null }
    if (columns?.some((token) => token.startsWith("a:")) === true) await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
    else await route.continue()
  })
  await openScreen(page, "/samples")
  await treeToggle(page, AVAILABILITY, "Category A").click()
  await columnBox(page, "Skin image: Data availability").click()

  const reset = page.getByRole("button", { name: "Reset the columns" })
  await expect(page.getByRole("heading", { name: "The view failed to load.", exact: true })).toBeVisible()
  await expect(viewLink(page, "Patients")).toBeVisible()
  await expect(reset).toBeVisible()
  await page.reload()
  await expect(reset).toBeVisible()
  await reset.click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  await expect.poll(() => storedColumns(page, SAMPLES_KEY)).toBeNull()
})

test("the button of the Patients view that failed returns to the default columns of the Patients view, and keeps the columns of the Samples view", async ({ page }) => {
  let failing = true
  await page.route((url) => url.pathname === "/result/patients", async (route) => {
    if (failing) await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
    else await route.continue()
  })
  await page.goto("/patients")
  await storeColumns(page, "patients", ["f:sex"])
  await storeColumns(page, "samples", ["f:age"])
  await page.reload()
  const reset = page.getByRole("button", { name: "Reset the columns" })
  await expect(reset).toBeVisible()
  failing = false
  await reset.click()
  await expectHeaders(page, ["Samples", ...headersOf(FIRST_OF_PATIENTS)])
  expect(await storedColumns(page, "media.columns.patients")).toBeNull()
  expect(await storedColumns(page, SAMPLES_KEY)).toBe(JSON.stringify(["f:age"]))
})

test("after a person chooses a column, the table scrolls to the right or to the left until the column is in sight", async ({ page }) => {
  await openScreen(page, "/samples")
  const scroller = tableScroller(page)
  /** How much of the header with the text is out of sight at the two edges of the part of the table, in pixels. */
  const hidden = (header: string): Promise<{ left: number, right: number }> => scroller.evaluate((part, text) => {
    const cells = [...part.querySelectorAll<HTMLElement>("thead th")]
    const cell = cells.find((one) => one.textContent.trim() === text)
    // Only a column before the column covers the column.
    const stays = cells.slice(0, cells.findIndex((one) => one === cell)).filter((one) => one.dataset.stays !== undefined).reduce((width, one) => width + one.offsetWidth, 0)
    const box = cell?.getBoundingClientRect()
    const place = part.getBoundingClientRect()
    return { left: Math.max(0, Math.round(place.left + stays - (box?.left ?? Number.NaN))), right: Math.max(0, Math.round((box?.right ?? Number.NaN) - (place.left + part.clientWidth))) }
  }, header)

  // A column of a meta field is the last column of the table, after the right edge of the part.
  await treeButton(page, META, "Open").click()
  await columnBox(page, "RNA-seq: File Path").click()
  await expect.poll(() => headerTexts(page)).toContain("RNA-seq: File Path")
  // The header of the new column shows a color for a moment, and no other header does.
  const colored = (): Promise<string[]> => page.locator("thead th").evaluateAll((cells) => cells.filter((cell) => cell.getAnimations().length > 0).map((cell) => cell.textContent.trim()))
  expect(await colored()).toEqual(["RNA-seq: File Path"])
  await expect.poll(colored).toEqual([])
  await expect.poll(() => hidden("RNA-seq: File Path")).toEqual({ left: 0, right: 0 })
  expect(await scroller.evaluate((part) => part.scrollLeft)).toBeGreaterThan(0)

  // The first column of the table is before the left edge of the part now.
  await columnBox(page, "Research").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Research")
  await columnBox(page, "Research").click()
  await expect.poll(() => headerTexts(page)).toContain("Research")
  await expect.poll(() => hidden("Research")).toEqual({ left: 0, right: 0 })

  // A column before the left edge is then next to the columns that stay before the column. The column of the ids is after the column, and does not cover it.
  await scroller.evaluate((part) => {
    part.scrollLeft = part.scrollWidth
  })
  await columnBox(page, "Research ID").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Research ID")
  await columnBox(page, "Research ID").click()
  await expect.poll(() => headerTexts(page)).toContain("Research ID")
  const [checks, researchId] = [page.locator("thead th").first(), page.getByRole("columnheader", { name: "Research ID", exact: true })]
  await expect.poll(async () => Math.abs(await researchId.evaluate((cell) => cell.getBoundingClientRect().left) - await checks.evaluate((cell) => cell.getBoundingClientRect().right))).toBeLessThan(1)

  // The column of the ids of the rows leaves its place at the left edge, and comes back to a place in sight.
  await scroller.evaluate((part) => {
    part.scrollLeft = part.scrollWidth
  })
  await columnBox(page, "Sample ID").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Sample ID")
  await columnBox(page, "Sample ID").click()
  await expect.poll(() => headerTexts(page)).toContain("Sample ID")
  await expect.poll(() => hidden("Sample ID")).toEqual({ left: 0, right: 0 })

  // A column that leaves the table does not move the table.
  const before = await scroller.evaluate((part) => part.scrollLeft)
  await columnBox(page, "Sex").click()
  await expect.poll(() => headerTexts(page)).not.toContain("Sex")
  expect(await scroller.evaluate((part) => part.scrollLeft)).toBe(before)
})

test("the Columns pane tells what the columns decide, and the marks of a data availability column", async ({ page }) => {
  await openScreen(page, "/samples")
  await expect(columnsPane(page).getByText("The table and the TSV file have these columns.", { exact: true })).toBeVisible()
  await openScreen(page, "/patients")
  await expect(columnsPane(page).getByText("The table and the TSV file have these columns. A row has the values of all samples of the patient, not only of the matching samples.", { exact: true })).toBeVisible()
  const legend = columnsSection(page, AVAILABILITY)
  await expect(legend.getByText("Available", { exact: true })).toBeVisible()
  await expect(legend.getByText("Not available", { exact: true })).toBeVisible()
})

test("the input of the Columns pane keeps only the columns with the text in their names, opens the items, and returns to the trees from before after a person removes the text", async ({ page }) => {
  await openScreen(page, "/samples")
  const pane = columnsPane(page)
  const input = pane.getByRole("searchbox", { name: "Find a column", exact: true })
  const status = pane.getByRole("status")
  const names = async (section: string): Promise<string[]> => (await columnsSection(page, section).getByRole("checkbox").all()).length === 0
    ? []
    : (await columnBoxesOf(columnsSection(page, section))).map((box) => box.name)
  await expect(status).toBeEmpty()
  // A person opened this item before the search.
  await treeToggle(page, META, "Category C").click()

  // Every meta field with "path" in its name, in any case of the letters.
  const paths = ALL_COLUMNS.filter((column) => column.kind === "meta" && column.key.toLowerCase().includes("path"))
  expect(paths.length).toBeGreaterThan(5)
  await input.fill(" PATH ")
  await expect(status).toHaveText(`The list shows ${String(paths.length)} of ${String(ALL_COLUMNS.length)} columns.`)
  await expect(columnsSection(page, "Fields")).toBeHidden()
  await expect(columnsSection(page, AVAILABILITY)).toBeHidden()
  await expect.poll(async () => (await names(META)).filter((name) => !name.startsWith("Meta fields of "))).toEqual(headersOf(paths))
  // The items are open for the text, so the tree has no button that opens every item.
  await expect(treeButton(page, META, "Open")).toHaveCount(0)

  // A text that is only in the name of a data type keeps the columns of the data type, and the data type stays closed.
  await input.fill("rna-")
  await expect(columnBox(page, "RNA-seq: Data availability")).toBeVisible()
  await expect(columnBox(page, "処方 (Medication data): Data availability")).toHaveCount(0)
  await expect(columnBox(page, "Data availability of Category A")).toHaveCount(0)
  await expect(columnBox(page, "Meta fields of Category A")).toHaveCount(0)
  await expect(treeToggle(page, META, "RNA-seq")).toHaveAttribute("aria-expanded", "false")
  await treeToggle(page, META, "RNA-seq").click()
  await expect(columnBox(page, "RNA-seq: Library Prep")).toBeVisible()
  // Another text opens and closes the items again.
  await input.fill("rna")
  await expect(treeToggle(page, META, "RNA-seq")).toHaveAttribute("aria-expanded", "false")

  // A text in the name of a group keeps every data type of the group in the two trees.
  await input.fill("category b")
  for (const section of [AVAILABILITY, META]) {
    await expect(treeToggle(page, section, "Category B")).toHaveAttribute("aria-expanded", "false")
    await treeToggle(page, section, "Category B").click()
  }
  await expect.poll(() => names(AVAILABILITY)).toEqual(["Data availability of Category B", "RNA-seq: Data availability", "処方 (Medication data): Data availability"])
  await expect.poll(() => names(META)).toEqual(["Meta fields of Category B", "Meta fields of RNA-seq", "Meta fields of 処方 (Medication data)"])

  // The name of a field.
  await input.fill("sampling")
  await expect(columnBox(page, "Sampling date")).toBeVisible()
  await expect(columnsSection(page, AVAILABILITY)).toBeHidden()
  await expect(columnsSection(page, META)).toBeHidden()
  await expect(status).toHaveText(`The list shows 1 of ${String(ALL_COLUMNS.length)} columns.`)
  await input.fill("no such column")
  await expect(status).toHaveText("No column has \"no such column\" in its name.")
  await expect(pane.getByRole("checkbox")).toHaveCount(0)

  // The trees are as before: the item of the person is open, and the other items are closed.
  await input.fill("")
  await expect(status).toBeEmpty()
  await expect(treeToggle(page, META, "Category C")).toHaveAttribute("aria-expanded", "true")
  await expect(treeToggle(page, META, "Category A")).toHaveAttribute("aria-expanded", "false")
  // A press on an item during the search does not change the tree from before.
  await expect(treeToggle(page, AVAILABILITY, "Category B")).toHaveAttribute("aria-expanded", "false")
  await expect(treeToggle(page, META, "Category B")).toHaveAttribute("aria-expanded", "false")
  await expect(columnsSection(page, "Fields").getByRole("checkbox")).toHaveCount(FIELDS.length)
  await expect(treeButton(page, META, "Open")).toHaveCount(1)
})

test("an item in an item is open or closed as before after a person removes the text of the input of the Columns pane", async ({ page }) => {
  await openScreen(page, "/samples")
  const input = columnsPane(page).getByRole("searchbox", { name: "Find a column", exact: true })
  // A person opened an item in an item, and closed an item in an item after every item was open.
  await treeToggle(page, META, "Category A").click()
  await treeToggle(page, META, "Skin image").click()
  await treeButton(page, AVAILABILITY, "Open").click()
  await treeToggle(page, AVAILABILITY, "Child category D").click()

  // No column of the two trees has the text.
  await input.fill("AID")
  await expect(columnsSection(page, META)).toBeHidden()
  await expect(columnsSection(page, AVAILABILITY)).toBeHidden()
  await input.fill("")
  await expect(treeToggle(page, META, "Category A")).toHaveAttribute("aria-expanded", "true")
  await expect(treeToggle(page, META, "Skin image")).toHaveAttribute("aria-expanded", "true")
  await expect(treeToggle(page, AVAILABILITY, "Child category D")).toHaveAttribute("aria-expanded", "false")

  // The text is only in the name of the outer item, so the outer item is closed for the text.
  await input.fill("category a")
  await expect(treeToggle(page, META, "Category A")).toHaveAttribute("aria-expanded", "false")
  await expect(treeToggle(page, META, "Skin image")).toHaveCount(0)
  await input.fill("")
  await expect(treeToggle(page, META, "Skin image")).toHaveAttribute("aria-expanded", "true")
})

test("while a person finds a column, the checkbox of a group changes only the columns in the list, and the input stays in sight", async ({ page }) => {
  await openScreen(page, "/samples")
  const input = columnsPane(page).getByRole("searchbox", { name: "Find a column", exact: true })
  await input.fill("path")
  // The group has more meta fields than the paths.
  const group = columnsOfDataTypes("meta", ["RNAseq", "medicationData"])
  const paths = group.filter((column) => column.kind === "meta" && column.key === "File Path")
  expect(paths).toHaveLength(2)
  expect(group.length).toBeGreaterThan(2)
  await expect(treeRow(page, META, "Category B")).toContainText("0 of 2")
  await columnBox(page, "Meta fields of Category B").click()
  await expectHeaders(page, [...headersOf(FIRST_OF_SAMPLES), ...headersOf(paths)])
  await expect(columnBox(page, "Meta fields of Category B")).toHaveAttribute("aria-checked", "true")

  // The pane scrolls below the input.
  await columnsPane(page).locator("[data-pane-scroller]").evaluate((part) => {
    part.scrollTop = part.scrollHeight
  })
  await expect(input).toBeInViewport()

  // Without the text, the group has a part of its columns, and a press adds the other columns.
  await input.fill("")
  await expect(treeRow(page, META, "Category B")).toContainText("2 of 3")
  await expect(columnBox(page, "Meta fields of Category B")).toHaveAttribute("aria-checked", "mixed")

  // The text does not stay after a move to the other view.
  await input.fill("path")
  await viewLink(page, "Patients").click()
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
  await expect(columnsPane(page).getByRole("searchbox")).toHaveValue("")
})

test("in the Patients view, the table scrolls to a new column at the end of the table, and not to the column before", async ({ page }) => {
  await openScreen(page, "/patients")
  await storeColumns(page, "patients", [...FIRST_OF_PATIENTS.map((column) => `f:${column.field}`), "a:skinImage", "a:microbiome", "a:cutometer"])
  await openScreen(page, "/patients")
  await treeButton(page, AVAILABILITY, "Open").click()
  await columnBox(page, "Nerve imaging: Data availability").click()
  await expect.poll(() => headerTexts(page)).toContain("Nerve imaging")
  const right = (part: Locator): Promise<number> => part.evaluate((element) => Math.round(element.getBoundingClientRect().left + element.clientWidth))
  await expect.poll(async () => await right(page.getByRole("columnheader", { name: "Nerve imaging", exact: true })) - await right(tableScroller(page))).toBeLessThanOrEqual(1)
})

test("the column of the patient ids is next to the other columns that stay after a new column makes these columns narrower, in a table that fits in its place", async ({ page }) => {
  await openScreen(page, "/patients")
  await storeColumns(page, "patients", ["f:patientId"])
  await openScreen(page, "/patients")
  await page.setViewportSize({ width: 1500, height: 800 })
  const space = async (): Promise<number> => Math.abs(await page.locator("thead th").nth(2).evaluate((cell) => cell.getBoundingClientRect().left) - await page.locator("thead th").nth(1).evaluate((cell) => cell.getBoundingClientRect().right))
  const width = (): Promise<number> => page.locator("thead th").nth(1).evaluate((cell) => cell.getBoundingClientRect().width)
  await expect.poll(space).toBeLessThan(1)
  const before = await width()
  await columnBox(page, "Sex").click()
  await expect.poll(() => headerTexts(page)).toEqual(["Samples", "AID", "Sex"])
  expect(await width()).toBeLessThan(before)
  await expect.poll(space).toBeLessThan(1)
})

test("Try again asks for the result again after the request for the result failed", async ({ page }) => {
  let fails = true
  await page.route((url) => url.pathname === "/result/samples", async (route) => {
    if (fails) await route.fulfill({ status: 500, contentType: "text/plain", body: "Unexpected Server Error" })
    else await route.continue()
  })
  await page.goto("/samples?v.sex=Male")
  await expect(page.getByRole("heading", { name: "The view failed to load.", exact: true })).toBeVisible()
  fails = false
  await page.getByRole("button", { name: "Try again" }).click()
  await expectHeaders(page, headersOf(FIRST_OF_SAMPLES))
  expect(new URL(page.url()).search).toBe("?v.sex=Male")
})
