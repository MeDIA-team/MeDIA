import type { Locator, Page } from "@playwright/test"

import { HYDRATED_ATTRIBUTE } from "../../app/hydrated"

/**
 * Opens a page of the app and waits until React hydrates the page.
 *
 * A click before the hydration reaches only the HTML of the server, and the scripts of
 * the page do not handle the click.
 */
export async function openScreen(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await page.locator(`html[${HYDRATED_ATTRIBUTE}]`).waitFor({ state: "attached" })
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

/** The link of the bar at the top that opens a view. A header of the table can have the name of a view in its text. */
export function viewLink(page: Page, name: "Patients" | "Samples"): Locator {
  return page.getByRole("navigation", { name: "Views" }).getByRole("link", { name })
}
