import { expect, type Locator, type Page } from "@playwright/test"

import { HYDRATED_ATTRIBUTE } from "../../app/hydrated"

/**
 * Opens a page of the app, and waits until React hydrates the page and the page has its
 * first result.
 *
 * A click before the hydration reaches only the HTML of the server, and the scripts of
 * the page do not handle the click. The first response of a view has no result: the
 * browser asks for the result after the hydration.
 */
export async function openScreen(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await page.locator(`html[${HYDRATED_ATTRIBUTE}]`).waitFor({ state: "attached" })
  await page.locator("main:not([aria-busy=true])").waitFor({ state: "attached" })
}

/** The headers of the columns of the table, without the mark of the sort order. The first cell of the header has the checkbox of the rows, and is not a column. */
export async function headerTexts(page: Page): Promise<string[]> {
  return (await page.locator("thead th").allInnerTexts()).slice(1).map((text) => text.replace(/[▲▼]/g, "").trim())
}

/** The cells of each row of the table, in the column with the header. */
async function columnCells(page: Page, header: string): Promise<string> {
  const index = (await headerTexts(page)).indexOf(header)
  if (index < 0) throw new Error(`The table has no column ${JSON.stringify(header)}.`)
  // The cell of the checkbox is the first cell of a row.
  return `tbody tr td:nth-child(${String(index + 2)})`
}

/** The text of the cell of each row of the table, in the column with the header. */
export async function columnTexts(page: Page, header: string): Promise<string[]> {
  return page.locator(await columnCells(page, header)).allInnerTexts()
}

/** The link of the header of a column, which changes the sort order. Another part of a view can have a link with the name of a column. */
export function headerLink(page: Page, name: string): Locator {
  return page.locator("thead").getByRole("link", { name, exact: true })
}

/** The part of a view in which the table scrolls. The header of the table stays at the top of the part. */
export function tableScroller(page: Page): Locator {
  return page.locator("main section table").locator("xpath=..")
}

/** How far a part scrolled down, in pixels. */
export async function scrolledDown(part: Locator): Promise<number> {
  return part.evaluate((element) => element.scrollTop)
}

/**
 * Turns the wheel of the mouse over a part, as a person who scrolls the part, and waits
 * until the part scrolled. A script can also scroll a part that a person cannot scroll,
 * so the test uses the wheel.
 */
export async function wheelOver(page: Page, part: Locator, direction: "down" | "right"): Promise<void> {
  const place = (): Promise<number> => part.evaluate((element, down) => (down ? element.scrollTop : element.scrollLeft), direction === "down")
  const before = await place()
  await part.hover()
  await page.mouse.wheel(direction === "right" ? 300 : 0, direction === "down" ? 300 : 0)
  await expect.poll(place).toBeGreaterThan(before)
}

/**
 * How much of an element a person sees through the element and the parts around it:
 * 1 for an element that is not pale.
 */
export async function shownOpacity(element: Locator): Promise<number> {
  return element.evaluate((start) => {
    let opacity = 1
    for (let part: Element | null = start; part !== null; part = part.parentElement) opacity *= Number(getComputedStyle(part).opacity)
    return Math.round(opacity * 100) / 100
  })
}

/** The link of the bar at the top that opens a view. A header of the table can have the name of a view in its text. */
export function viewLink(page: Page, name: "Patients" | "Samples"): Locator {
  return page.getByRole("navigation", { name: "Views" }).getByRole("link", { name })
}

/** The condition of the field with the label, in the Conditions pane. */
export function condition(page: Page, label: string): Locator {
  return page.getByRole("complementary", { name: "Conditions" }).getByRole("group", { name: label, exact: true })
}

export interface Choice {
  text: string
  /** The text of the count next to the choice, or the empty text for a choice without a count. */
  count: string
  checked: boolean
}

/** The choices that a person sees in a part of the Conditions pane, in the order of the pane. A choice in a closed group is not in sight. */
export async function choicesOf(part: Locator): Promise<Choice[]> {
  return part.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => ({
    text: box.textContent,
    count: box.nextElementSibling?.textContent ?? "",
    checked: box.getAttribute("aria-checked") === "true",
  })))
}

/** The texts of the conditions above the table, without the mark that removes a condition. */
export async function chipTexts(page: Page): Promise<string[]> {
  return (await page.getByRole("list", { name: "Conditions of the result" }).getByRole("listitem").allInnerTexts()).map((text) => text.replace(/\s*×\s*$/, "").trim())
}

/** The Columns pane of a view. */
export function columnsPane(page: Page): Locator {
  return page.getByRole("complementary", { name: "Columns" })
}

/** The checkbox of the Columns pane with the name: the label of a field, `<data type>: <column>`, `Data availability of <group>`, or `Meta fields of <item>`. */
export function columnBox(page: Page, name: string): Locator {
  return columnsPane(page).getByRole("checkbox", { name, exact: true })
}

/** A section of the Columns pane: `Fields`, the tree of the data availability, or the tree of the meta fields. */
export function columnsSection(page: Page, section: string): Locator {
  return columnsPane(page).getByRole("group", { name: section, exact: true })
}

/** The button with the mark that opens and closes an item of a tree of the Columns pane. The two trees have an item for the same group. */
export function treeToggle(page: Page, section: string, name: string): Locator {
  return columnsSection(page, section).getByRole("button", { name, exact: true })
}

export interface ColumnBox {
  name: string
  /** `true`, `false`, or `mixed`. */
  state: string
}

/** The checkboxes that a person sees in a part of the Columns pane, in the order of the pane. A checkbox in a closed item is not in sight. */
export async function columnBoxesOf(part: Locator): Promise<ColumnBox[]> {
  return part.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => ({
    name: box.getAttribute("aria-label") ?? "",
    state: box.getAttribute("aria-checked") ?? "",
  })))
}

/** For each row of the table, whether the cell of the data availability column with the header tells that the data are available. */
export async function availabilityTexts(page: Page, header: string): Promise<boolean[]> {
  return page.locator(`${await columnCells(page, header)} [role=img]`).evaluateAll((marks) => marks.map((mark) => mark.getAttribute("aria-label") === "Available"))
}

/** The line above the table with the selected rows of the view. The Conditions pane of the Samples view also has a part with the name of the selected patients. */
export function selectionBar(page: Page, view: "patients" | "samples"): Locator {
  return page.locator("main section").getByRole("group", { name: `Selected ${view}`, exact: true })
}

/** The checkbox of the row with the id: the id of a patient in the Patients view, and the id of a sample in the Samples view. */
export function rowBox(page: Page, view: "patients" | "samples", id: string): Locator {
  return page.locator("tbody").getByRole("checkbox", { name: `Select the ${view === "patients" ? "patient" : "sample"} ${id}`, exact: true })
}

/** The checkbox of the header of the table, which stands for the rows of the page. */
export function pageBox(page: Page): Locator {
  return page.locator("thead").getByRole("checkbox")
}

/** For each row of the table, whether the checkbox of the row is on. */
export async function rowStates(page: Page): Promise<boolean[]> {
  return page.locator("tbody").getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-checked") === "true"))
}

/** The ids of the selected rows of a view in the storage of the browser, in the order of the storage. */
export async function storedSelection(page: Page, view: "patients" | "samples"): Promise<string[]> {
  const text = await page.evaluate((key) => window.localStorage.getItem(key), `media.selected.${view}`)
  return text === null ? [] : JSON.parse(text) as string[]
}

/** Stores the ids as the selected rows of a view, as the app does. The page must be a page of the app. */
export async function storeSelection(page: Page, view: "patients" | "samples", ids: readonly string[]): Promise<void> {
  await page.evaluate(([key, text]) => {
    window.localStorage.setItem(key ?? "", text ?? "")
  }, [`media.selected.${view}`, JSON.stringify(ids)])
}

/** The number of selected patients in the bar at the top of a view. */
export function selectedPatientsText(page: Page): Locator {
  return page.locator("header").getByText(/^Selected patients: /)
}

/** Stores the texts as the columns of a view, as the app does. The page must be a page of the app, and a view shows the columns after it opens again. */
export async function storeColumns(page: Page, view: "patients" | "samples", tokens: readonly string[]): Promise<void> {
  await page.evaluate(([key, text]) => {
    window.localStorage.setItem(key ?? "", text ?? "")
  }, [`media.columns.${view}`, JSON.stringify(tokens)])
}

/** The button that exports rows of a view as TSV: all matching rows, next to the counts, or the selected rows, in the line of the selected rows. */
export function exportButton(page: Page, rows: "matching" | "selected"): Locator {
  return page.locator("main section").getByRole("button", { name: new RegExp(`^Export TSV \\(.* ${rows} `) })
}
