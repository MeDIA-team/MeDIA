import type { Locator, Page } from "@playwright/test"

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

/** The headers of the table, without the mark of the sort order. */
export async function headerTexts(page: Page): Promise<string[]> {
  return (await page.locator("thead th").allInnerTexts()).map((text) => text.replace(/[▲▼]/g, "").trim())
}

/** The text of the cell of each row of the table, in the column with the header. */
export async function columnTexts(page: Page, header: string): Promise<string[]> {
  const index = (await headerTexts(page)).indexOf(header)
  if (index < 0) throw new Error(`The table has no column ${JSON.stringify(header)}.`)
  return page.locator(`tbody tr td:nth-child(${index + 1})`).allInnerTexts()
}

/** The link of the header of a column, which changes the sort order. Another part of a view can have a link with the name of a column. */
export function headerLink(page: Page, name: string): Locator {
  return page.locator("thead").getByRole("link", { name, exact: true })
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

/** The button that opens and closes an item of a tree of the Columns pane. The two trees have an item for the same group. */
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
  const index = (await headerTexts(page)).indexOf(header)
  if (index < 0) throw new Error(`The table has no column ${JSON.stringify(header)}.`)
  return page.locator(`tbody tr td:nth-child(${String(index + 1)}) [role=img]`).evaluateAll((marks) => marks.map((mark) => mark.getAttribute("aria-label") === "Available"))
}
