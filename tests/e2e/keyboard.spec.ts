import { expect, test, type Page } from "@playwright/test"

import { ALL_PATIENTS, ALL_SAMPLES, count } from "./_data"
import { chip, columnsPane, condition, currentPage, openScreen, pageLink, selectionBar, tableScroller, viewLink } from "./_screen"

/** The name of the control with the focus, or its text for a control without a name. The empty text tells that no control has the focus. */
function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement
    if (element === null || element === document.body) return ""
    return element.getAttribute("aria-label") ?? element.textContent.trim()
  })
}

/** The query of the URL of the page. */
function queryOf(page: Page): string {
  return decodeURIComponent(new URL(page.url()).search)
}

test("the first two stops of the Tab key are the buttons that move the focus to the table and to the Columns pane", async ({ page }) => {
  await openScreen(page, "/patients")
  const toTable = page.getByRole("button", { name: "Skip to the table" })
  // A person does not see the button without the focus.
  await expect(toTable).not.toBeInViewport()

  await page.keyboard.press("Tab")
  expect(await focused(page)).toBe("Skip to the table")
  await expect(toTable).toBeInViewport()
  await page.keyboard.press("Enter")
  expect(await focused(page)).toBe("Table of patients")
  // The next stop is the first control of the part with the table, and not a control of the Conditions pane.
  await page.keyboard.press("Tab")
  expect(await focused(page)).toBe(`Select all ${count(ALL_PATIENTS)} matching patients`)

  await openScreen(page, "/samples")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  expect(await focused(page)).toBe("Skip to the Columns pane")
  await page.keyboard.press("Enter")
  await expect(columnsPane(page)).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(columnsPane(page).getByRole("checkbox").first()).toBeFocused()
})

test("after a press removes the control with the focus, a control next to it has the focus", async ({ page }) => {
  // A chip leaves the pane with its condition. The link that removes every condition gets the focus.
  await openScreen(page, "/patients?v.sex=Male&min.age=30")
  await chip(page, "Sex").focus()
  await page.keyboard.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?min.age=30")
  await expect.poll(() => focused(page)).toBe("Clear all")
  // The link leaves the pane with the last condition. The title of the pane gets the focus.
  await page.keyboard.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("")
  await expect.poll(() => focused(page)).toBe("Conditions")

  // The button that selects all rows keeps the focus while it waits, and gets the focus after the button that clears the selection leaves the line.
  const bar = selectionBar(page, "patients")
  const selectAll = bar.getByRole("button", { name: "Select all" })
  await selectAll.focus()
  await page.keyboard.press("Enter")
  await expect(bar.getByRole("status")).toHaveText(`${count(ALL_PATIENTS)} patients selected`)
  await expect(selectAll).toBeFocused()
  await bar.getByRole("button", { name: "Clear the selection" }).focus()
  await page.keyboard.press("Enter")
  await expect(bar.getByRole("status")).toHaveText("0 patients selected")
  await expect(selectAll).toBeFocused()
})

test("on the last page, the number of the page has the focus after the link to the next page leaves the list", async ({ page }) => {
  const last = Math.ceil(ALL_SAMPLES / 100)
  await openScreen(page, `/samples?s.size=100&s.page=${String(last - 1)}`)
  await pageLink(page, "next").focus()
  await page.keyboard.press("Enter")
  await expect(currentPage(page)).toHaveText(String(last))
  await expect(pageLink(page, "next")).toHaveCount(0)
  await expect(currentPage(page)).toBeFocused()
})

test("after a move to the other view, the link of the open view has the focus", async ({ page }) => {
  await openScreen(page, "/patients")
  await page.locator("tbody").getByRole("checkbox").first().click()
  await page.getByRole("link", { name: "Show samples of the selected patients" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/samples\?selected=1$/)
  await expect(viewLink(page, "Samples")).toBeFocused()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
})

test("the Space key presses a link with the look of a button, and the view does not scroll", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male")
  await pageLink(page, "next").focus()
  await page.keyboard.press("Space")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&s.page=2")
  await expect(currentPage(page)).toHaveText("2")
  expect(await page.locator("main").evaluate((main) => main.scrollTop)).toBe(0)

  await chip(page, "Sex").focus()
  await page.keyboard.press("Space")
  await expect.poll(() => queryOf(page)).toBe("")
})

test("the arrow keys move the mode of the condition on data types, and the modes are one stop of the Tab key", async ({ page }) => {
  await openScreen(page, "/samples?dt=microbiome&dt=RNAseq")
  const modes = condition(page, "Data type").getByRole("radio")
  await modes.nth(0).focus()
  await page.keyboard.press("ArrowRight")
  await expect.poll(() => queryOf(page)).toBe("?dt=microbiome&dt=RNAseq&mode=patient")
  await expect(modes.nth(1)).toBeChecked()
  await expect(modes.nth(1)).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect.poll(() => queryOf(page)).toBe("?dt=microbiome&dt=RNAseq")
  await expect(modes.nth(0)).toBeFocused()
  // The Tab key leaves the modes.
  await page.keyboard.press("Tab")
  expect(await modes.evaluateAll((radios) => radios.some((radio) => radio === document.activeElement))).toBe(false)
  // The text below the modes tells the mode of the condition.
  await expect(condition(page, "Data type").getByText("One sample has all selected data types.", { exact: true })).toBeVisible()
})

test("a value that gets the focus behind the columns that stay scrolls into sight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/patients")
  const scroller = tableScroller(page)
  await scroller.evaluate((part) => {
    part.scrollLeft = 400
    part.scrollTop = 300
  })
  // The edges of the part of the table that the columns and the header that stay do not cover.
  const edges = await page.evaluate(() => {
    const stays = document.querySelector("thead th:nth-child(2)")?.getBoundingClientRect()
    const header = document.querySelector("thead")?.getBoundingClientRect()
    return { left: stays?.right ?? Number.NaN, top: header?.bottom ?? Number.NaN }
  })
  // The first value of a row above the part in sight, in the column next to the columns that stay.
  const value = page.locator("tbody tr").nth(2).locator("td").nth(2).getByRole("button").first()
  await value.focus()
  const box = await value.evaluate((element) => element.getBoundingClientRect().toJSON() as { left: number, top: number })
  expect(box.left).toBeGreaterThanOrEqual(Math.floor(edges.left))
  expect(box.top).toBeGreaterThanOrEqual(Math.floor(edges.top))
})
