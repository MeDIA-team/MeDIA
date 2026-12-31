import { expect, type Locator, type Page } from "@playwright/test"

import { HYDRATED_ATTRIBUTE } from "../../app/hydrated"
import { expectedCounts } from "../../app/search/_model"
import type { Conditions } from "../../app/search/conditions"

import { ALL_PATIENTS, ALL_SAMPLES, SAMPLES, count } from "./_data"
import { expectAccepted } from "./_instance"

/**
 * Opens a page of the app, and waits until React hydrates the page and the page has its
 * first result.
 *
 * A click before the hydration reaches only the HTML of the server, and the scripts of
 * the page do not handle the click. The first response of a view has no result: the
 * browser asks for the result after the hydration.
 */
export async function openScreen(page: Page, path: string): Promise<void> {
  expectAccepted((await page.goto(path))?.status())
  await page.locator(`html[${HYDRATED_ATTRIBUTE}]`).waitFor({ state: "attached" })
  await page.locator("main:not([aria-busy=true])").waitFor({ state: "attached" })
}

/** The query of the URL of the page, with the characters of the conditions as text. */
export function queryOf(page: Page): string {
  return decodeURIComponent(new URL(page.url()).search)
}

/** The headers of the columns of the table. The first cell of the header has the checkbox of the rows, and is not a column. */
export async function headerTexts(page: Page): Promise<string[]> {
  return (await page.locator("thead th").allInnerTexts()).slice(1).map((text) => text.trim())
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

/** The cell of a row of the table, in the column with the header. The first row has the number 0. */
export async function cellOf(page: Page, header: string, row: number): Promise<Locator> {
  return page.locator(await columnCells(page, header)).nth(row)
}

/**
 * The cells of the table, row by row, without the cell of the checkbox of a row. A cell
 * of a data availability column is `Available` or `Not available`, and every other cell
 * is its text.
 */
export async function tableCells(page: Page): Promise<string[][]> {
  return page.locator("tbody tr").evaluateAll((rows) => rows.map((row) => Array.from(row.querySelectorAll("td")).slice(1).map((cell) => cell.querySelector("[role=img]")?.getAttribute("aria-label") ?? cell.innerText)))
}

/** The text of the header of a column, with the arrow of the sort order for the column of the order. */
export function headerLabel(page: Page, name: string): Locator {
  return page.locator("thead").getByRole("columnheader", { name, exact: true }).locator("span").first()
}

/** The text values of the table that a person presses to copy the value. The same value can be in more than one row. */
export function copyValue(page: Page, value: string): Locator {
  return page.locator("tbody").getByRole("button", { name: `Copy ${value}`, exact: true })
}

/** The part of a view in which the table scrolls. The header of the table stays at the top of the part. */
export function tableScroller(page: Page): Locator {
  return page.locator("main section table").locator("xpath=..")
}

/** The shadow at an edge of the table, which the table shows only while rows or columns are out of sight at the edge. */
export function tableShade(page: Page, edge: "top" | "bottom" | "right"): Locator {
  return tableScroller(page).locator(`xpath=following-sibling::*[@data-shade="${edge}"]`)
}

/** The part of a pane in which the sections of the pane scroll, below the title of the pane. */
export function paneScroller(page: Page, name: "Conditions" | "Columns"): Locator {
  return page.getByRole("complementary", { name }).locator("[data-pane-scroller]")
}

/** The shadow at an edge of a pane, which the pane shows only while a section is out of sight at the edge. */
export function paneShade(page: Page, name: "Conditions" | "Columns", edge: "top" | "bottom"): Locator {
  return page.getByRole("complementary", { name }).locator(`[data-shade="${edge}"]`)
}

/** The links to the pages of the table: the list above the table, or the list below the table. */
export function pagesNav(page: Page, place: "above" | "below" = "above"): Locator {
  return page.getByRole("navigation", { name: `Pages ${place} the table`, exact: true })
}

/** The link of a list of pages to the page with the number, to the page before the current page, or to the page after the current page. The first page has no link to a page before, and the last page has no link to a page after. */
export function pageLink(page: Page, target: number | "previous" | "next", place: "above" | "below" = "above"): Locator {
  const name = target === "previous" ? "Previous page" : target === "next" ? "Next page" : target.toLocaleString("en-US")
  return pagesNav(page, place).getByRole("link", { name, exact: true })
}

/** The number of the current page in a list of pages. */
export function currentPage(page: Page, place: "above" | "below" = "above"): Locator {
  return pagesNav(page, place).locator("[aria-current=page]")
}

/** The text with the rows of the page among all rows, for example `1–30 / 1,000`, above the table or below the table. A table of one page has the text without a list of pages. */
export function shownRows(page: Page, place: "above" | "below" = "above"): Locator {
  return page.locator(`[data-pager=${place}] p`)
}

/** The control above the table that names a choice of the table and opens the list of the other choices: the sort order, or the number of rows of a page. */
export function chooser(page: Page, label: "Sort by" | "Rows per page"): Locator {
  return page.locator(`main section summary[aria-label^="${label}: "]`)
}

/** The list of the choices of a control above the table. A person sees the list only after a press on the control. */
export function chooserList(page: Page, label: "Sort by" | "Rows per page"): Locator {
  return chooser(page, label).locator("xpath=following-sibling::div")
}

/** Opens the list of a control above the table, and presses the choice with the name. */
export async function choose(page: Page, label: "Sort by" | "Rows per page", name: string): Promise<void> {
  await chooser(page, label).click()
  await chooserList(page, label).getByRole("link", { name, exact: true }).click()
}

/** The control next to the sort order that turns the direction of the sort order around. */
export function sortDirection(page: Page): Locator {
  return chooser(page, "Sort by").locator("xpath=../following-sibling::*[1]")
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

/** The choices that a person sees in a part of the Conditions pane, in the order of the pane. A choice in a closed group is not in sight. The count of a choice is a `span`, and a text below a choice is not a count. */
export async function choicesOf(part: Locator): Promise<Choice[]> {
  return part.getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => ({
    text: box.textContent,
    count: box.nextElementSibling?.matches("span") === true ? box.nextElementSibling.textContent : "",
    checked: box.getAttribute("aria-checked") === "true",
  })))
}

/** The Conditions pane of a view. */
export function conditionsPane(page: Page): Locator {
  return page.getByRole("complementary", { name: "Conditions" })
}

/** The texts of the chips of the conditions, at the top of the Conditions pane: the name of the field, and the values. */
export async function chipTexts(page: Page): Promise<string[]> {
  return conditionsPane(page).getByRole("list", { name: "Applied conditions" }).getByRole("listitem").evaluateAll((chips) => chips.map((chip) => {
    const part = (name: string): string => chip.querySelector(`[data-chip=${name}]`)?.textContent.trim() ?? ""
    return `${part("field")}: ${part("value")}`
  }))
}

/** The chip of the condition of the field with the name, which removes the condition. */
export function chip(page: Page, name: string): Locator {
  return conditionsPane(page).getByRole("link", { name: `Remove the condition of ${name}`, exact: true })
}

/** The number of conditions next to the title of the Conditions pane. The pane has no number without a condition. */
export function conditionCount(page: Page): Locator {
  return conditionsPane(page).getByRole("heading", { name: "Conditions" }).locator("xpath=following-sibling::span")
}

/** The link of the Conditions pane that removes every condition. The pane has the link only with a condition. */
export function clearAll(page: Page): Locator {
  return conditionsPane(page).getByRole("link", { name: "Clear all", exact: true })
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

/** The button in the line of the name of a tree that opens or closes every item of the tree: the tree of the condition on data types, or a tree of the Columns pane. */
export function treeButton(page: Page, tree: string, action: "Open" | "Close"): Locator {
  return page.locator("main").getByRole("button", { name: `${action} all items of ${tree}`, exact: true })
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

/** The number of selected patients in the Samples view, next to the name of the condition on the selected patients in the Conditions pane. */
export function selectedPatientsCount(page: Page): Locator {
  return condition(page, "Selected patients").locator("h3 + span")
}

/** Stores the texts as the columns of a view, as the app does. The page must be a page of the app, and a view shows the columns after it opens again. */
export async function storeColumns(page: Page, view: "patients" | "samples", tokens: readonly string[]): Promise<void> {
  await page.evaluate(([key, text]) => {
    window.localStorage.setItem(key ?? "", text ?? "")
  }, [`media.columns.${view}`, JSON.stringify(tokens)])
}

/**
 * The button that exports rows of a view as TSV: all matching rows, below the counts in
 * the Conditions pane, or the selected rows, in the line of the selected rows. The button
 * of the selected rows has a short text, and its name has the number of the rows.
 */
export function exportButton(page: Page, rows: "matching" | "selected"): Locator {
  const part = rows === "matching" ? conditionsPane(page) : page.locator("main section")
  return part.getByRole("button", { name: new RegExp(`^Export TSV \\(.* ${rows} `) })
}

/**
 * Waits until a view shows the numbers of the patients and of the samples that match the
 * conditions, counted from the data entries. The two views have the same counts for the
 * same conditions. Only the Samples view has the condition on the selected patients.
 */
export async function expectCounts(page: Page, searched: Conditions): Promise<void> {
  const expected = expectedCounts(SAMPLES, "samples", searched)
  await expect(page.getByText(`${count(expected.patients)} / ${count(ALL_PATIENTS)} patients`)).toBeVisible()
  await expect(page.getByText(`${count(expected.samples)} / ${count(ALL_SAMPLES)} samples`)).toBeVisible()
}
