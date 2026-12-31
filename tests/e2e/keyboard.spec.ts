import { expect, test, type Locator, type Page } from "@playwright/test"

import { ALL_PATIENTS, ALL_SAMPLES, count } from "./_data"
import { chip, columnsPane, condition, currentPage, openScreen, pageLink, queryOf, selectionBar, viewLink } from "./_screen"

/** The name of the control with the focus, or its text for a control without a name. The empty text tells that no control has the focus. */
function focused(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement
    if (element === null || element === document.body) return ""
    return element.getAttribute("aria-label") ?? element.textContent.trim()
  })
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
  await expect(columnsPane(page).getByRole("searchbox", { name: "Find a column" })).toBeFocused()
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
  await bar.getByRole("button", { name: "Clear selection" }).focus()
  await page.keyboard.press("Enter")
  await expect(bar.getByRole("status")).toHaveText("0 patients selected")
  await expect(selectAll).toBeFocused()
})

test("a person who moved the focus to another part keeps the focus there after a control of the first part leaves the page", async ({ page }) => {
  await openScreen(page, "/patients?v.sex=Male")
  const nextPage = pageLink(page, "next")
  await chip(page, "Sex").focus()
  await nextPage.focus()
  // The press of a script does not move the focus.
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("a[aria-label='Remove the condition of Sex']")?.click()
  })
  await expect.poll(() => queryOf(page)).toBe("")
  await expect(chip(page, "Sex")).toHaveCount(0)
  await expect(nextPage).toBeFocused()
})

test("no control has the focus after a view opens, also while the view waits for its first result", async ({ page }) => {
  await page.route((url) => url.pathname === "/result/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  await page.goto("/patients")
  await expect(page.getByText("Loading the patients…")).toBeVisible()
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" })
  expect(await focused(page)).toBe("")
  await expect(page.locator("tbody tr")).toHaveCount(30)
  expect(await focused(page)).toBe("")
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

for (const name of ["Try again", "Reset the columns"]) {
  test(`after a press on "${name}" shows the result of a view that failed, the link of the open view has the focus`, async ({ page }) => {
    let failing = true
    await page.route((url) => url.pathname === "/result/patients", async (route) => {
      if (failing) await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
      else await route.continue()
    })
    await page.goto("/patients")
    const button = page.getByRole("button", { name })
    await expect(button).toBeVisible()
    // The view had no control with the focus before the failure.
    expect(await focused(page)).toBe("")
    // The button keeps the focus while the view fails again.
    await button.focus()
    await Promise.all([page.waitForResponse((one) => new URL(one.url()).pathname === "/result/patients"), page.keyboard.press("Enter")])
    await expect(page.locator("main")).toHaveAttribute("aria-busy", "false")
    await expect(button).toBeFocused()

    failing = false
    await page.keyboard.press("Enter")
    await expect(page.locator("tbody tr")).toHaveCount(30)
    await expect(viewLink(page, "Patients")).toBeFocused()
  })
}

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

test("a person who holds the Space key on a chip removes only the condition of the chip", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male&min.age=20&min.samplingDate=2020-01-01")
  await chip(page, "Sex").focus()
  // The second press of a key that is down is a repeat of the key.
  await page.keyboard.down("Space")
  await expect.poll(() => focused(page)).toBe("Clear all")
  for (let repeat = 0; repeat < 3; repeat += 1) await page.keyboard.down("Space")
  await page.keyboard.up("Space")
  await page.waitForTimeout(500)
  expect(queryOf(page)).toBe("?min.age=20&min.samplingDate=2020-01-01")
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
  // The first mode is next to the last mode.
  await page.keyboard.press("ArrowLeft")
  await expect.poll(() => queryOf(page)).toBe("?dt=microbiome&dt=RNAseq&mode=any")
  await expect(modes.nth(2)).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect.poll(() => queryOf(page)).toBe("?dt=microbiome&dt=RNAseq")
  await expect(modes.nth(0)).toBeFocused()
  // The Tab key leaves the modes.
  await page.keyboard.press("Tab")
  expect(await modes.evaluateAll((radios) => radios.some((radio) => radio === document.activeElement))).toBe(false)
  // The text below the modes tells the mode of the condition.
  await expect(condition(page, "Data type").getByText("One sample has all selected data types.", { exact: true })).toBeVisible()
})

test("an arrow key with the Alt, Control, or Meta key does not move the mode of the condition on data types, and stays a key of the browser", async ({ page }) => {
  await openScreen(page, "/samples?mode=any")
  const any = condition(page, "Data type").getByRole("radio", { name: "Any" })
  await any.focus()
  await page.evaluate(() => {
    window.addEventListener("keydown", (event) => {
      document.documentElement.dataset.prevented = String(event.defaultPrevented)
    })
  })
  for (const key of ["Alt", "Control", "Meta"]) {
    await page.keyboard.press(`${key}+ArrowLeft`)
    await page.waitForTimeout(300)
    expect(queryOf(page), key).toBe("?mode=any")
    await expect(any, key).toBeFocused()
    // The browser gets the key, for example to go back.
    await expect(page.locator("html"), key).toHaveAttribute("data-prevented", "false")
  }
})

/**
 * Scrolls the table until a value is in the part of the table at the place, in pixels from
 * the left edge and from the top. The browser scrolls to a value outside the part in
 * another way than to a value that is in the part and behind a cell that stays.
 */
async function placeValue(value: Locator, left: number, top: number): Promise<void> {
  await value.evaluate((element, place) => {
    const part = element.closest("[data-table-scroller]")
    if (part === null) throw new Error("The value is not in the table.")
    const [box, around] = [element.getBoundingClientRect(), part.getBoundingClientRect()]
    part.scrollLeft += box.left - around.left - place.left
    part.scrollTop += box.top - around.top - place.top
  }, { left, top })
}

/** The place of an edge of an element in the window. */
function edgeOf(element: Locator, edge: "left" | "right" | "top" | "bottom"): Promise<number> {
  return element.evaluate((one, name) => Math.round(one.getBoundingClientRect()[name]), edge)
}

test("a value that gets the focus behind the columns that stay, or behind the header, scrolls into sight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/patients")
  const stays = page.locator("thead th").nth(1)
  const value = page.locator("tbody tr").nth(6).locator("td").nth(2).getByRole("button").first()
  await placeValue(value, 20, 4)
  expect(await edgeOf(value, "left")).toBeLessThan(await edgeOf(stays, "right"))
  expect(await edgeOf(value, "top")).toBeLessThan(await edgeOf(stays, "bottom"))
  await value.focus()
  expect(await edgeOf(value, "left")).toBeGreaterThanOrEqual(await edgeOf(stays, "right"))
  expect(await edgeOf(value, "top")).toBeGreaterThanOrEqual(await edgeOf(stays, "bottom"))
})

test("a value that gets the focus behind the column of the ids scrolls into sight", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await openScreen(page, "/patients")
  // The column of the research ids is the column after the patient ids. The other columns that stay end before the place of the value.
  const aid = page.locator("thead th").nth(3)
  const value = page.locator("tbody tr").first().locator("td").nth(4).getByRole("button").first()
  await placeValue(value, 130, 50)
  expect(await edgeOf(value, "left")).toBeLessThan(await edgeOf(aid, "right"))
  expect(await edgeOf(value, "left")).toBeGreaterThan(await edgeOf(page.locator("thead th").nth(1), "right"))
  await value.focus()
  expect(await edgeOf(value, "left")).toBeGreaterThanOrEqual(await edgeOf(aid, "right"))
})
