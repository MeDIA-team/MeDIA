import type { Page } from "@playwright/test"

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
