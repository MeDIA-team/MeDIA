import { expect, test, type Locator, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedDataTypeCounts, expectedFieldValues, expectedPatientRows, expectedSampleRows, matching } from "../../app/search/_model"
import type { Conditions, DataTypeMode, View } from "../../app/search/conditions"

import { ALL_SAMPLES, CONFIG, SAMPLES, count } from "./_data"
import { chip, chipTexts, choicesOf, clearAll, columnTexts, condition, conditionCount, conditionsPane, expectCounts, openScreen, paneScroller, paneShade, queryOf, scrolledDown, shownRows, storeSelection, treeButton, viewLink, wheelOver, type Choice } from "./_screen"

const MALE: Conditions = conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] })

/** The largest number of values that a view lists for a field, and the number of values that a field lists at first. */
const LISTED = 30
const FIRST = 6

/** The choices of a `string` field with a few values, counted from the data entries: each value, and "no value". */
function fieldChoices(view: View, searched: Conditions, fieldId: string): Choice[] {
  const expected = expectedFieldValues(SAMPLES, view, searched, fieldId, { contains: "", limit: LISTED })
  const condition = searched.values.find((one) => one.field === fieldId)
  return [
    ...expected.values.map((item) => ({ text: item.value, count: count(item.count), checked: condition?.values.includes(item.value) ?? false })),
    { text: "(no value)", count: count(expected.noValue), checked: condition?.noValue ?? false },
  ]
}

/** The choices of the data types with the ids, counted from the data entries. */
function dataTypeChoices(view: View, searched: Conditions, ids: readonly string[], labels: readonly string[]): Choice[] {
  const counts = expectedDataTypeCounts(CONFIG, SAMPLES, view, searched)
  return ids.map((id, index) => ({ text: labels[index] ?? "", count: count(counts.get(id) ?? -1), checked: searched.dataTypes.ids.includes(id) }))
}

const DATE_MESSAGE = "Enter a date from 0001-01-01 to 9999-12-31, or leave the box empty."

/** Whether the input has digits that are not a value of the input. */
async function badInput(input: Locator): Promise<boolean> {
  return input.evaluate((element: HTMLInputElement) => element.validity.badInput)
}

/** Presses a part with the mouse, and holds the button of the mouse for about the time of a person. The press is at the place of the part before the press. */
async function press(page: Page, part: Locator): Promise<void> {
  const place = await part.boundingBox()
  if (place === null) throw new Error("The part is not in sight.")
  await page.mouse.move(place.x + 20, place.y + place.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(80)
  await page.mouse.up()
}

test("the Conditions pane lists the values of a field with the count of each value, and the counts count the rows of the view", async ({ page }) => {
  const [inPatients, inSamples] = [fieldChoices("patients", conditions(), "sex"), fieldChoices("samples", conditions(), "sex")]
  expect(inPatients.map((choice) => choice.text)).toEqual(["Female", "Male", "(no value)"])
  expect(inPatients).not.toEqual(inSamples)

  await openScreen(page, "/patients")
  await expect.poll(() => choicesOf(condition(page, "Sex"))).toEqual(inPatients)
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expect.poll(() => choicesOf(condition(page, "Sex"))).toEqual(inSamples)
  // Every sample has a research, so the field has no choice "no value".
  await expect.poll(async () => (await choicesOf(condition(page, "Research"))).map((choice) => choice.text)).not.toContain("(no value)")
})

test("a press on a value searches with the value, a second value of the field widens the result, and a press on a selected value removes the value", async ({ page }) => {
  const maleOrNone = conditions({ values: [{ field: "sex", values: ["Male"], noValue: true }] })
  const none = conditions({ values: [{ field: "sex", values: [], noValue: true }] })
  await openScreen(page, "/samples?s.page=3")
  const sex = condition(page, "Sex")

  await sex.getByRole("checkbox", { name: "Male", exact: true }).click()
  // The table starts at the first page, because the conditions give other rows.
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expectCounts(page, MALE)
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male"])
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(expectedSampleRows(CONFIG, SAMPLES, MALE, { columns: [], sort: null, limit: 30, offset: 0 }).map((row) => row.sampleId))
  // The counts of the field do not use the condition of the field itself, and the counts of another field do.
  await expect.poll(() => choicesOf(sex)).toEqual(fieldChoices("samples", MALE, "sex"))
  expect(fieldChoices("samples", MALE, "sex").map((choice) => choice.count)).toEqual(fieldChoices("samples", conditions(), "sex").map((choice) => choice.count))
  await expect.poll(() => choicesOf(condition(page, "Disease category"))).toEqual(fieldChoices("samples", MALE, "diseaseCategory"))
  expect(fieldChoices("samples", MALE, "diseaseCategory")).not.toEqual(fieldChoices("samples", conditions(), "diseaseCategory"))

  await sex.getByRole("checkbox", { name: "(no value)" }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&none=sex$/)
  await expectCounts(page, maleOrNone)
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male, (no value)"])
  expect(expectedCounts(SAMPLES, "samples", maleOrNone).samples).toBeGreaterThan(expectedCounts(SAMPLES, "samples", MALE).samples)

  await sex.getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?none=sex$/)
  await expectCounts(page, none)
  await expect.poll(() => choicesOf(sex)).toEqual(fieldChoices("samples", none, "sex"))

  // The step back of the browser returns to the conditions from before.
  await page.goBack()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&none=sex$/)
  await expectCounts(page, maleOrNone)
  await expect(sex.getByRole("checkbox", { name: "Male", exact: true })).toBeChecked()
})

test("the Space key changes a choice that has the focus", async ({ page }) => {
  await openScreen(page, "/patients")
  const male = condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true })
  await male.focus()
  await page.keyboard.press("Space")
  await expect(page).toHaveURL(/\/patients\?v\.sex=Male$/)
  await expect(male).toBeChecked()
  await expectCounts(page, MALE)
})

test("the Space key chooses the mode of the condition on data types that has the focus", async ({ page }) => {
  await openScreen(page, "/patients")
  const any = page.getByRole("radio", { name: "Any", exact: true })
  await any.focus()
  await page.keyboard.press("Space")
  await expect(page).toHaveURL(/\/patients\?mode=any$/)
  await expect(any).toBeChecked()
  await expect(page.getByRole("radio", { name: "All in one sample" })).not.toBeChecked()
})

test("the Conditions pane scrolls in its place, and stays there after a change of a condition, so that a person sees the choice that changed", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 })
  await openScreen(page, "/samples")
  const pane = paneScroller(page, "Conditions")
  const other = condition(page, "Disease category").getByRole("checkbox", { name: "Other", exact: true })
  await expect(other).not.toBeInViewport()
  // The pane has a shadow only at an edge with a section out of sight.
  await expect(paneShade(page, "Conditions", "bottom")).toBeVisible()
  await expect(paneShade(page, "Conditions", "top")).toHaveCount(0)
  // A person scrolls the pane with the wheel of the mouse.
  await wheelOver(page, pane, "down")
  await expect(paneShade(page, "Conditions", "top")).toBeVisible()
  await other.scrollIntoViewIfNeeded()
  const before = await scrolledDown(pane)
  expect(before).toBeGreaterThan(0)
  // The conditions scroll, and the window does not: the counts at the top of the pane stay in sight.
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expectCounts(page, conditions())
  await expect(page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`)).toBeInViewport()
  // The title of the pane stays at the top of the pane.
  await expect(conditionsPane(page).getByRole("heading", { name: "Conditions" })).toBeInViewport()

  const place = (await other.boundingBox())?.y ?? Number.NaN
  await other.click()
  await expect(page).toHaveURL(/\/samples\?v\.diseaseCategory=Other$/)
  await expect(other).toBeChecked()
  await expectCounts(page, conditions({ values: [{ field: "diseaseCategory", values: ["Other"], noValue: false }] }))
  // The chip of the condition is a new line at the top of the pane, above the choice. The choice stays at its place in the window.
  await expect.poll(() => chipTexts(page)).toEqual(["Disease category: Other"])
  expect(Math.abs(((await other.boundingBox())?.y ?? Number.NaN) - place)).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  // The title of the pane has the number of conditions, also while the chips are out of sight.
  await expect(conditionCount(page)).toHaveText("1 condition")
  await expect(conditionCount(page)).toBeInViewport()

  await pane.evaluate((part) => {
    part.scrollTop = part.scrollHeight
  })
  await expect(paneShade(page, "Conditions", "bottom")).toHaveCount(0)
  await expect(paneShade(page, "Conditions", "top")).toBeVisible()
  // A list of values grows below the lower edge of the pane. The pane has the shadow again, without a scroll.
  await condition(page, "Disease").getByRole("button", { name: /more$/ }).click()
  await expect(paneShade(page, "Conditions", "bottom")).toBeVisible()
})

test("a field lists its first values, a button shows the other values, and a selected value is always in sight", async ({ page }) => {
  const all = fieldChoices("samples", conditions(), "disease").slice(0, -1)
  expect(all.length).toBeGreaterThan(FIRST)
  expect(all.length).toBeLessThanOrEqual(LISTED)
  const noValue = fieldChoices("samples", conditions(), "disease").at(-1)
  const last = all.at(-1)?.text ?? ""

  await openScreen(page, "/samples")
  const disease = condition(page, "Disease")
  await expect.poll(() => choicesOf(disease)).toEqual([...all.slice(0, FIRST), noValue])
  await disease.getByRole("button", { name: `${all.length - FIRST} more` }).click()
  await expect.poll(() => choicesOf(disease)).toEqual([...all, noValue])

  await disease.getByRole("checkbox", { name: last, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`v\\.disease=${last}$`))
  await expect(disease.getByRole("checkbox", { name: last, exact: true })).toBeChecked()
  // The list stays open after the search.
  await expect.poll(async () => (await choicesOf(disease)).map((choice) => choice.text)).toEqual([...all.map((choice) => choice.text), "(no value)"])
  await disease.getByRole("button", { name: "Show less" }).click()
  await expect.poll(async () => (await choicesOf(disease)).map((choice) => choice.text)).toEqual([...all.slice(0, FIRST).map((choice) => choice.text), last, "(no value)"])

  // After a person opens the URL again, the list is closed, and the selected value is in the list.
  await openScreen(page, page.url())
  await expect.poll(async () => (await choicesOf(disease)).map((choice) => [choice.text, choice.checked])).toEqual([...all.slice(0, FIRST).map((choice) => [choice.text, false]), [last, true], ["(no value)", false]])
  await expect(disease.getByRole("button", { name: `${all.length - FIRST - 1} more` })).toBeVisible()
})

test("the limits of a range search after the Enter key and after the focus leaves the input, and not after each key", async ({ page }) => {
  const range = (min: number | null, max: number | null): Conditions => conditions({ ranges: [{ field: "age", min, max }] })
  await openScreen(page, "/samples")
  // The requests for the result of the view, after the request of the first result.
  const searches: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") searches.push(decodeURIComponent(new URL(request.url()).search))
  })
  const from = page.getByLabel("Age: from")
  const to = page.getByLabel("Age: to")

  await from.pressSequentially("20")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?min\.age=20$/)
  await expectCounts(page, range(20, null))
  await expect.poll(() => chipTexts(page)).toEqual(["Age: from 20"])
  // One search for the limit 20, and no search for the limit 2.
  expect(searches.filter((search) => search.includes("min.age="))).toHaveLength(1)

  await to.pressSequentially("60")
  await page.getByRole("heading", { name: "Conditions" }).click()
  await expect(page).toHaveURL(/\/samples\?min\.age=20&max\.age=60$/)
  await expectCounts(page, range(20, 60))
  await expect.poll(() => chipTexts(page)).toEqual(["Age: 20 – 60"])
  expect(expectedCounts(SAMPLES, "samples", range(20, 60)).samples).toBeLessThan(expectedCounts(SAMPLES, "samples", range(20, null)).samples)

  await from.fill("")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?max\.age=60$/)
  await expectCounts(page, range(null, 60))
  await expect.poll(() => chipTexts(page)).toEqual(["Age: to 60"])

  // The focus leaves the two inputs without a change, and the view does not search again.
  await to.focus()
  await page.getByRole("heading", { name: "Conditions" }).click()
  await page.getByLabel("Sampling date: from").fill("2022-01-01")
  await page.getByLabel("Sampling date: from").press("Enter")
  await expect(page).toHaveURL(/\/samples\?max\.age=60&min\.samplingDate=2022-01-01$/)
  expect(searches).toEqual(["?min.age=20", "?min.age=20&max.age=60", "?max.age=60", "?max.age=60&min.samplingDate=2022-01-01"])
})

test("the limits of a range of dates search with the dates", async ({ page }) => {
  const searched = conditions({ ranges: [{ field: "samplingDate", min: "2022-01-01", max: "2023-12-31" }] })
  expect(expectedCounts(SAMPLES, "samples", searched).samples).toBeGreaterThan(0)
  await openScreen(page, "/patients")
  await page.getByLabel("Sampling date: from").fill("2022-01-01")
  await page.getByLabel("Sampling date: from").press("Enter")
  await expect(page).toHaveURL(/\/patients\?min\.samplingDate=2022-01-01$/)
  await page.getByLabel("Sampling date: to").fill("2023-12-31")
  await page.getByLabel("Sampling date: to").press("Enter")
  await expect(page).toHaveURL(/\/patients\?min\.samplingDate=2022-01-01&max\.samplingDate=2023-12-31$/)
  await expectCounts(page, searched)
  await expect.poll(() => chipTexts(page)).toEqual(["Sampling date: 2022-01-01 – 2023-12-31"])
})

test("a date searches a short time after the two inputs have whole days, without the Enter key, and not for the years of the digits that a person enters before", async ({ page }) => {
  const from2022: Conditions = conditions({ ranges: [{ field: "samplingDate", min: "2022-01-01", max: null }] })
  await openScreen(page, "/samples")
  const searches: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") searches.push(decodeURIComponent(new URL(request.url()).search))
  })
  const from = page.getByLabel("Sampling date: from")
  // The month, the day, and the year, in the order of the date input of the locale of the tests. The input has the years 0002, 0020, and 0202 before the year 2022, each for longer than the wait before a search.
  await from.focus()
  await from.pressSequentially("01012022", { delay: 700 })
  await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2022-01-01$/)
  await expectCounts(page, from2022)
  expect(searches).toEqual(["?min.samplingDate=2022-01-01"])
  // The focus is still in the input, and leaves the input without another search.
  await expect(from).toBeFocused()
  await page.getByRole("heading", { name: "Conditions" }).click()
  await expectCounts(page, from2022)
  expect(searches).toEqual(["?min.samplingDate=2022-01-01"])

  // An empty input removes the limit, also without the Enter key.
  await from.fill("")
  await expect(page).toHaveURL(/\/samples$/)
  await expectCounts(page, conditions())
})

test("the wait of a date holds for the upper limit, and a date that changes during the wait searches one time, for the last date", async ({ page }) => {
  await openScreen(page, "/samples?min.samplingDate=2022-01-01")
  const searches: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") searches.push(decodeURIComponent(new URL(request.url()).search))
  })
  const to = page.getByLabel("Sampling date: to")
  // The input has the years 0002, 0020, and 0202 before the year 2023, each for longer than the wait before a search.
  await to.focus()
  await to.pressSequentially("12312023", { delay: 700 })
  await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2022-01-01&max\.samplingDate=2023-12-31$/)
  expect(searches).toEqual(["?min.samplingDate=2022-01-01&max.samplingDate=2023-12-31"])

  // The second date follows the first date before the end of the wait.
  await to.fill("2024-06-30")
  await to.fill("2025-06-30")
  await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2022-01-01&max\.samplingDate=2025-06-30$/)
  await expectCounts(page, conditions({ ranges: [{ field: "samplingDate", min: "2022-01-01", max: "2025-06-30" }] }))
  expect(searches).toEqual(["?min.samplingDate=2022-01-01&max.samplingDate=2023-12-31", "?min.samplingDate=2022-01-01&max.samplingDate=2025-06-30"])
})

test("an integer does not search before the Enter key, also after the wait of a date", async ({ page }) => {
  await openScreen(page, "/samples?min.age=20")
  const from = page.getByLabel("Age: from")
  await from.fill("")
  // The wait before the search of a date is 0.5 seconds.
  await page.waitForTimeout(1500)
  await expect(page).toHaveURL(/\/samples\?min\.age=20$/)
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples$/)
})

test("the line of the focus of an input is on the line of the input, and not next to the line", async ({ page }) => {
  await openScreen(page, "/samples")
  for (const input of [page.getByRole("searchbox", { name: "Find a value of AID" }), page.getByLabel("Age: from"), page.getByLabel("Sampling date: to")]) {
    await input.focus()
    const line = await input.evaluate((element) => ({ style: getComputedStyle(element).outlineStyle, offset: getComputedStyle(element).outlineOffset, border: getComputedStyle(element).borderTopWidth }))
    expect(line).toEqual({ style: "solid", offset: "-1px", border: "1px" })
  }
})

test.describe("with the clock of the browser on a day soon after the last sampling date, in a time zone with another date than UTC", () => {
  test.use({ timezoneId: "Asia/Tokyo" })

  test("a period of a date field searches from its first day until today, and is the selected choice while the range is the range of the period", async ({ page }) => {
    const from = (min: string | null, max: string | null = null): Conditions => conditions({ ranges: min === null && max === null ? [] : [{ field: "samplingDate", min, max }] })
    // 01:30 on January 10 in the time zone of the browser, and January 9 in UTC.
    await page.clock.setFixedTime(new Date("2027-01-09T16:30:00Z"))
    await openScreen(page, "/samples")
    const periods = condition(page, "Sampling date").getByRole("group", { name: "Sampling date: period until today" })
    const selected = periods.locator("[aria-current=true]")
    await expect(periods.getByRole("link")).toHaveText(["All", "1 month", "6 months", "1 year", "5 years"])
    await expect(selected).toHaveText(["All"])

    const month = expectedCounts(SAMPLES, "samples", from("2026-12-10")).samples
    expect(month).toBeGreaterThan(0)
    await periods.getByRole("link", { name: "1 month" }).click()
    await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2026-12-10$/)
    await expectCounts(page, from("2026-12-10"))
    await expect(selected).toHaveText(["1 month"])
    await expect(page.getByLabel("Sampling date: from")).toHaveValue("2026-12-10")
    await expect(page.getByLabel("Sampling date: to")).toHaveValue("")
    await expect.poll(() => chipTexts(page)).toEqual(["Sampling date: from 2026-12-10"])

    // A longer period has more samples, and replaces the range.
    await periods.getByRole("link", { name: "5 years" }).click()
    await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2022-01-10$/)
    await expectCounts(page, from("2022-01-10"))
    expect(expectedCounts(SAMPLES, "samples", from("2022-01-10")).samples).toBeGreaterThan(month)
    await expect(selected).toHaveText(["5 years"])
    for (const [name, first] of [["6 months", "2026-07-10"], ["1 year", "2026-01-10"]] as const) {
      await periods.getByRole("link", { name }).click()
      await expect(page).toHaveURL(new RegExp(`/samples\\?min\\.samplingDate=${first}$`))
      await expect(selected).toHaveText([name])
    }

    // A range with an upper limit is the range of no period.
    await page.getByLabel("Sampling date: to").fill("2026-06-30")
    await page.getByLabel("Sampling date: to").press("Enter")
    await expect(page).toHaveURL(/\/samples\?min\.samplingDate=2026-01-10&max\.samplingDate=2026-06-30$/)
    await expectCounts(page, from("2026-01-10", "2026-06-30"))
    await expect(selected).toHaveCount(0)

    // "All" removes the range, and keeps the other conditions.
    await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
    await expect(page).toHaveURL(/v\.sex=Male/)
    await periods.getByRole("link", { name: "All" }).click()
    await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
    await expectCounts(page, MALE)
    await expect(selected).toHaveText(["All"])
    await expect(page.getByLabel("Sampling date: from")).toHaveValue("")
    await expect(page.getByLabel("Sampling date: to")).toHaveValue("")
  })

  test("the URL of a period has the date and not the period, so the URL shows the same samples on a later day, and the period is then not the selected choice", async ({ page }) => {
    const searched = conditions({ ranges: [{ field: "samplingDate", min: "2026-12-10", max: null }] })
    await page.clock.setFixedTime(new Date("2027-01-09T16:30:00Z"))
    await openScreen(page, "/samples")
    const periods = condition(page, "Sampling date").getByRole("group", { name: "Sampling date: period until today" })
    await periods.getByRole("link", { name: "1 month" }).click()
    await expectCounts(page, searched)
    const url = page.url()

    await page.clock.setFixedTime(new Date("2027-03-01T03:00:00Z"))
    await openScreen(page, url)
    await expectCounts(page, searched)
    await expect(periods.locator("[aria-current=true]")).toHaveCount(0)
    await expect(page.getByLabel("Sampling date: from")).toHaveValue("2026-12-10")
  })
})

test("a limit that is not an integer shows a message and does not search", async ({ page }) => {
  await openScreen(page, "/samples?v.sex=Male")
  const age = condition(page, "Age")
  const from = page.getByLabel("Age: from")

  await from.fill("2x")
  await from.press("Enter")
  await expect(age.getByRole("alert")).toHaveText("Enter a whole number, or leave the box empty.")
  await expect(from).toHaveAttribute("aria-invalid", "true")
  await expect(page.getByLabel("Age: to")).not.toHaveAttribute("aria-invalid")
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expectCounts(page, MALE)

  await from.fill(" 30 ")
  await from.press("Enter")
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=30$/)
  await expect(age.getByRole("alert")).toHaveCount(0)
  await expect(from).toHaveValue("30")
})

test("\"Clear all\" empties a limit that is not an integer and a part of a date, and removes their messages", async ({ page }) => {
  await openScreen(page, "/patients?v.sex=Male")
  const age = page.getByLabel("Age: from")
  await age.fill("abc")
  await age.press("Enter")
  await expect(condition(page, "Age").getByRole("alert")).toHaveCount(1)
  const date = page.getByLabel("Sampling date: from")
  await date.focus()
  await page.keyboard.type("0231")

  await clearAll(page).click()
  await expect(page).toHaveURL(/\/patients$/)
  await expectCounts(page, conditions())
  await expect(age).toHaveValue("")
  await expect.poll(() => badInput(date)).toBe(false)
  await expect(condition(page, "Age").getByRole("alert")).toHaveCount(0)
  await expect(condition(page, "Sampling date").getByRole("alert")).toHaveCount(0)
})

test("a date that the calendar does not have shows a message, and keeps the limit from before", async ({ page }) => {
  await openScreen(page, "/patients?min.samplingDate=2020-02-01")
  const counts = await conditionsPane(page).getByRole("group", { name: "Result" }).innerText()
  const from = page.getByLabel("Sampling date: from")
  await from.focus()
  await page.keyboard.type("02312020")
  // The browser shows the digits, and gives the page an empty text.
  expect(await from.evaluate((input: HTMLInputElement) => [input.value, input.validity.badInput])).toEqual(["", true])
  // Longer than the wait of a date.
  await page.waitForTimeout(1000)
  expect(queryOf(page)).toBe("?min.samplingDate=2020-02-01")

  await page.keyboard.press("Enter")
  await expect(condition(page, "Sampling date").getByRole("alert")).toHaveText(DATE_MESSAGE)
  await expect(from).toHaveAttribute("aria-invalid", "true")
  expect(queryOf(page)).toBe("?min.samplingDate=2020-02-01")
  expect(await conditionsPane(page).getByRole("group", { name: "Result" }).innerText()).toBe(counts)

  // A day of the calendar replaces the limit, and removes the message.
  await from.fill("2020-03-31")
  await expect(page).toHaveURL(/\/patients\?min\.samplingDate=2020-03-31$/)
  await expect(condition(page, "Sampling date").getByRole("alert")).toHaveCount(0)
})

test("a part of a date shows a message after the focus leaves the input, and does not search", async ({ page }) => {
  await openScreen(page, "/patients")
  const from = page.getByLabel("Sampling date: from")
  await from.focus()
  await page.keyboard.type("0231")
  await page.getByLabel("Age: from").focus()
  await expect(condition(page, "Sampling date").getByRole("alert")).toHaveText(DATE_MESSAGE)
  expect(queryOf(page)).toBe("")
})

test("the link for no range empties an input with a date that the calendar does not have", async ({ page }) => {
  await openScreen(page, "/patients?min.samplingDate=2020-02-01")
  const from = page.getByLabel("Sampling date: from")
  await from.focus()
  await page.keyboard.type("02312020")

  await condition(page, "Sampling date").getByRole("link", { name: "All", exact: true }).click()
  await expect(page).toHaveURL(/\/patients$/)
  await expectCounts(page, conditions())
  await expect.poll(() => badInput(from)).toBe(false)
  await expect(condition(page, "Sampling date").getByRole("alert")).toHaveCount(0)
})

test("the tree of the data types opens a group, and the three modes combine the selected data types", async ({ page }) => {
  const ids = ["microbiome", "RNAseq"]
  const selected = (mode: DataTypeMode): Conditions => conditions({ dataTypes: { ids, mode } })
  // The three modes give three different results for these two data types.
  expect(new Set((["sample", "patient", "any"] as const).map((mode) => expectedCounts(SAMPLES, "samples", selected(mode)).samples)).size).toBe(3)
  const categoryA = ["skinImage", "microbiome", "cutometer"]
  const labelsA = ["Skin image", "Microbiome", "Cutometer"]

  await openScreen(page, "/patients")
  const dataType = condition(page, "Data type")
  // Every group is closed at first.
  await expect.poll(() => choicesOf(dataType)).toEqual([])
  await dataType.locator("summary", { hasText: "Category A" }).click()
  await expect.poll(() => choicesOf(dataType)).toEqual(dataTypeChoices("patients", conditions(), categoryA, labelsA))

  await dataType.getByRole("checkbox", { name: "Microbiome", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome$/)
  await dataType.locator("summary", { hasText: "Category B" }).click()
  await dataType.getByRole("checkbox", { name: "RNA-seq", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq$/)
  await expect(page.getByRole("radio", { name: "All in one sample" })).toBeChecked()
  await expectCounts(page, selected("sample"))
  await expect.poll(() => chipTexts(page)).toEqual(["Data type: All in one sample: Microbiome, RNA-seq"])
  await expect.poll(async () => (await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("sample"), categoryA, labelsA))

  await page.getByRole("radio", { name: "All in one patient" }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq&mode=patient$/)
  await expect(page.getByRole("radio", { name: "All in one patient" })).toBeChecked()
  await expectCounts(page, selected("patient"))
  await expect.poll(() => chipTexts(page)).toEqual(["Data type: All in one patient: Microbiome, RNA-seq"])
  await expect.poll(async () => (await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("patient"), categoryA, labelsA))

  await page.getByRole("radio", { name: "Any" }).click()
  await expect(page).toHaveURL(/\/patients\?dt=microbiome&dt=RNAseq&mode=any$/)
  await expectCounts(page, selected("any"))
  await expect.poll(async () => (await choicesOf(dataType)).slice(0, 3)).toEqual(dataTypeChoices("patients", selected("any"), categoryA, labelsA))

  // The Samples view has the same conditions, and counts samples next to the data types.
  await viewLink(page, "Samples").click()
  await expect(page).toHaveURL(/\/samples\?dt=microbiome&dt=RNAseq&mode=any$/)
  await expectCounts(page, selected("any"))
  await expect.poll(async () => (await choicesOf(condition(page, "Data type"))).slice(0, 3)).toEqual(dataTypeChoices("samples", selected("any"), categoryA, labelsA))
})

test("the mode \"All in one patient\" with a range of a second field and two values of a third field gives the patients, the samples, and the counts of the data entries, in the two views", async ({ page }) => {
  type Nodes = typeof CONFIG.selector.dataType
  // Every data type, in the order of the tree of the config file.
  const leavesOf = (nodes: Nodes): { id: string, label: string }[] => nodes.flatMap((node) => (node.child === undefined ? [{ id: node.id, label: node.label }] : leavesOf(node.child)))
  const leaves = leavesOf(CONFIG.selector.dataType)
  const allChoices = (view: View, searched: Conditions): Choice[] => dataTypeChoices(view, searched, leaves.map((leaf) => leaf.id), leaves.map((leaf) => leaf.label))
  const from = "2022-01-01"
  const selected = (mode: DataTypeMode, categories = ["AD", "Normal"], min: string | null = from): Conditions => conditions({
    dataTypes: { ids: ["microbiome", "clinicalLabData"], mode },
    values: [{ field: "diseaseCategory", values: categories, noValue: false }],
    ranges: min === null ? [] : [{ field: "samplingDate", min, max: null }],
  })
  const inPatient = selected("patient")
  const expected = expectedCounts(SAMPLES, "samples", inPatient)
  // The three modes give three different results for these conditions.
  expect(new Set((["sample", "patient", "any"] as const).map((mode) => expectedCounts(SAMPLES, "samples", selected(mode)).samples)).size).toBe(3)
  // The second value of the field widens the result.
  expect(expected.samples).toBeGreaterThan(expectedCounts(SAMPLES, "samples", selected("patient", ["AD"])).samples)
  // The range applies to each sample with a selected data type. Without this rule, more patients match: the patients that match without the range, and that have a matching sample in the range.
  const later = matching(SAMPLES, "samples", selected("patient", ["AD", "Normal"], null)).filter((sample) => (sample.values.get("samplingDate") ?? []).some((date) => date >= from))
  expect(expected.patients).toBeLessThan(new Set(later.map((sample) => sample.patientId)).size)

  const patients = expectedPatientRows(CONFIG, SAMPLES, inPatient, { columns: [], sort: null, limit: 30, offset: 0 })
  // Some of these patients have samples that do not match.
  expect(patients.some((row) => row.matchingSamples < row.samples)).toBe(true)
  await openScreen(page, `/patients?dt=microbiome&dt=clinicalLabData&mode=patient&v.diseaseCategory=AD&v.diseaseCategory=Normal&min.samplingDate=${from}`)
  await expectCounts(page, inPatient)
  await expect.poll(() => chipTexts(page)).toEqual(["Data type: All in one patient: Microbiome, 血液検査データ", "Disease category: AD, Normal", `Sampling date: from ${from}`])
  await expect.poll(() => columnTexts(page, "AID")).toEqual(patients.map((row) => row.patientId))
  await expect.poll(() => columnTexts(page, "Samples")).toEqual(patients.map((row) => `${String(row.matchingSamples)} of ${String(row.samples)}`))
  // The count of a data type counts the patients of the result that have the data type, and the count of a value does not use the two values of its own field.
  await treeButton(page, "Data type", "Open").click()
  await expect.poll(() => choicesOf(condition(page, "Data type"))).toEqual(allChoices("patients", inPatient))
  await expect.poll(() => choicesOf(condition(page, "Disease category"))).toEqual(fieldChoices("patients", inPatient, "diseaseCategory"))
  await expect.poll(() => choicesOf(condition(page, "Sex"))).toEqual(fieldChoices("patients", inPatient, "sex"))

  // The Samples view has the same conditions and the same counts, and counts samples next to the data types and the values.
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expectCounts(page, inPatient)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(expectedSampleRows(CONFIG, SAMPLES, inPatient, { columns: [], sort: null, limit: 30, offset: 0 }).map((row) => row.sampleId))
  await treeButton(page, "Data type", "Open").click()
  await expect.poll(() => choicesOf(condition(page, "Data type"))).toEqual(allChoices("samples", inPatient))
  expect(allChoices("samples", inPatient)).not.toEqual(allChoices("patients", inPatient))
  await expect.poll(() => choicesOf(condition(page, "Disease category"))).toEqual(fieldChoices("samples", inPatient, "diseaseCategory"))

  // The mode "All in one sample" keeps the other conditions.
  await page.getByRole("radio", { name: "All in one sample" }).click()
  await expect(page.getByRole("radio", { name: "All in one sample" })).toBeChecked()
  await expectCounts(page, selected("sample"))
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(expectedSampleRows(CONFIG, SAMPLES, selected("sample"), { columns: [], sort: null, limit: 30, offset: 0 }).map((row) => row.sampleId))
  await expect.poll(() => choicesOf(condition(page, "Data type"))).toEqual(allChoices("samples", selected("sample")))
})

test("the buttons in the line of the name of the condition on data types open and close every group of the tree, also a group in a group", async ({ page }) => {
  // The labels of the data types, in the order of the tree of the config file.
  const labels = (nodes: typeof CONFIG.selector.dataType): string[] => nodes.flatMap((node) => (node.child === undefined ? [node.label] : labels(node.child)))
  const all = labels(CONFIG.selector.dataType)
  expect(all.length).toBeGreaterThan(5)
  await openScreen(page, "/samples")
  const dataType = condition(page, "Data type")
  const texts = async (): Promise<string[]> => (await choicesOf(dataType)).map((choice) => choice.text)
  // Every group is closed at first.
  await expect.poll(() => texts()).toEqual([])

  await treeButton(page, "Data type", "Open").click()
  await expect.poll(texts).toEqual(all)

  // After a person closes one group, the button opens the group again.
  await dataType.locator("summary").filter({ hasText: "Category A" }).click()
  await expect.poll(texts).toEqual(all.slice(3))
  await treeButton(page, "Data type", "Open").click()
  await expect.poll(texts).toEqual(all)

  // The button also closes a group with a selected data type. The chip still shows the condition.
  await dataType.getByRole("checkbox", { name: "Cytokine", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?dt=cytokine$/)
  await treeButton(page, "Data type", "Close").click()
  await expect.poll(texts).toEqual([])
  await expect.poll(() => chipTexts(page)).toEqual(["Data type: Cytokine"])
  await expect(page).toHaveURL(/\/samples\?dt=cytokine$/)

  await treeButton(page, "Data type", "Open").click()
  await expect.poll(texts).toEqual(all)
  await expect(dataType.getByRole("checkbox", { name: "Cytokine", exact: true })).toBeChecked()
  // The buttons are only in the line of the name of a tree.
  await expect(page.locator("main").getByRole("button", { name: /^Open all items of / })).toHaveCount(3)
})

test("a group with a selected data type is open when the view opens, and stays open after the data type leaves the condition", async ({ page }) => {
  // The data type is in a group in a group.
  await openScreen(page, "/samples?dt=cytokine")
  const dataType = condition(page, "Data type")
  await expect.poll(async () => (await choicesOf(dataType)).map((choice) => [choice.text, choice.checked])).toEqual([["Genome", false], ["Histology", false], ["血液検査データ", false], ["Cytokine", true], ["Nerve imaging", false]])

  await dataType.getByRole("checkbox", { name: "Cytokine" }).click()
  await expect(page).toHaveURL(/\/samples$/)
  await expectCounts(page, conditions())
  await expect.poll(async () => (await choicesOf(dataType)).map((choice) => choice.text)).toEqual(["Genome", "Histology", "血液検査データ", "Cytokine", "Nerve imaging"])
})

test("the chips of the conditions are in the Conditions pane and not above the table, a chip removes its condition, and \"Clear all\" removes every condition and keeps the table", async ({ page }) => {
  const maleFrom20: Conditions = { ...MALE, ranges: [{ field: "age", min: 20, max: null }] }
  await openScreen(page, "/samples")
  // Without a condition, the pane has no chip, no "Clear all", and no number next to its title.
  await expect(page.getByRole("list", { name: "Applied conditions" })).toHaveCount(0)
  await expect(clearAll(page)).toHaveCount(0)
  await expect(conditionCount(page)).toHaveCount(0)

  await openScreen(page, "/samples?dt=genome&v.sex=Male&min.age=20&s.sort=f%3Aage&s.size=10")
  await expect.poll(() => chipTexts(page)).toEqual(["Data type: Genome", "Sex: Male", "Age: from 20"])
  await expect(page.getByRole("list", { name: "Applied conditions" })).toHaveCount(1)
  await expect(conditionCount(page)).toHaveText("3 conditions")
  // The chips are above the first choice of the pane, and "Clear all" is in the line above the chips.
  const y = async (part: ReturnType<typeof clearAll>): Promise<number> => (await part.boundingBox())?.y ?? Number.NaN
  expect(await y(conditionsPane(page).getByRole("list", { name: "Applied conditions" }))).toBeLessThan(await y(condition(page, "Selected patients")))
  expect(await y(clearAll(page))).toBeLessThan(await y(conditionsPane(page).getByRole("list", { name: "Applied conditions" })))

  // The whole chip is the link that removes its condition.
  await chip(page, "Data type").click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=20&s\.sort=f%3Aage&s\.size=10$/)
  await expectCounts(page, maleFrom20)
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male", "Age: from 20"])

  await clearAll(page).click()
  await expect(page).toHaveURL(/\/samples\?s\.sort=f%3Aage&s\.size=10$/)
  await expectCounts(page, conditions())
  await expect(page.getByRole("list", { name: "Applied conditions" })).toHaveCount(0)
  // The pane follows the URL.
  await expect(page.getByLabel("Age: from")).toHaveValue("")
  await expect(condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true })).not.toBeChecked()
  await expect(shownRows(page)).toHaveText(`1–10 / ${count(ALL_SAMPLES)}`)
  await expect(page.locator("th[aria-sort=ascending]")).toHaveText(/Age/)
})

test("a press on a choice right after a person enters a limit applies the limit and the choice, although the chip of the limit moves the choice", async ({ page }) => {
  // The limit and the choice are in sight without a scroll. The browser keeps the choice in its place in a pane that scrolled.
  await page.setViewportSize({ width: 1920, height: 950 })
  await openScreen(page, "/patients")
  await page.getByLabel("Age: from").fill("30")
  expect(await scrolledDown(paneScroller(page, "Conditions"))).toBe(0)
  await press(page, condition(page, "Sex").getByRole("checkbox", { name: "Female", exact: true }))
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Female&min.age=30")
  // The chips change after the press.
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Female", "Age: from 30"])
})

test("a press on a chip right after a person enters a limit removes the condition of the chip, and keeps the limit", async ({ page }) => {
  // The chip and the input are in sight together without a scroll.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openScreen(page, "/patients?v.sex=Male")
  await page.getByLabel("Age: from").fill("30")
  expect(await scrolledDown(paneScroller(page, "Conditions"))).toBe(0)
  await press(page, chip(page, "Sex"))
  await expect.poll(() => queryOf(page)).toBe("?min.age=30")
  await expect.poll(() => chipTexts(page)).toEqual(["Age: from 30"])
})

test("a press on a choice below a range chooses the choice, although the message of the range comes or leaves", async ({ page }) => {
  // The range and the choice are in sight without a scroll.
  await page.setViewportSize({ width: 1920, height: 1080 })
  const choice = condition(page, "Disease category").getByRole("checkbox").first()
  const to = page.getByLabel("Age: to")
  const message = condition(page, "Age").getByRole("alert")

  await openScreen(page, "/patients")
  await to.fill("abc")
  await press(page, choice)
  await expect.poll(() => queryOf(page)).toMatch(/^\?v\.diseaseCategory=[^&]+$/)
  // The message comes after the press.
  await expect(message).toHaveCount(1)

  await openScreen(page, "/patients?min.age=60")
  await to.fill("30")
  await press(page, choice)
  await expect.poll(() => queryOf(page)).toMatch(/^\?v\.diseaseCategory=[^&]+&min\.age=60$/)
  await expect(message).toHaveCount(1)

  await openScreen(page, "/patients")
  await to.fill("abc")
  await to.press("Enter")
  await expect(message).toHaveCount(1)
  await to.fill("30")
  await press(page, choice)
  await expect.poll(() => queryOf(page)).toMatch(/^\?v\.diseaseCategory=[^&]+&max\.age=30$/)
  await expect(message).toHaveCount(0)
})

test("a press on a choice right after a person enters a limit chooses the choice, although the number of the samples of the selected patients comes", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openScreen(page, "/samples")
  await storeSelection(page, "patients", [...new Set(SAMPLES.map((sample) => sample.patientId))].slice(0, 100))
  await openScreen(page, "/samples?selected=1")
  await page.getByLabel("Age: from").fill("30")
  await press(page, condition(page, "Sex").getByRole("checkbox", { name: "Female", exact: true }))
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Female&min.age=30&selected=1")
  await expect(condition(page, "Selected patients").getByText("match the other conditions.")).toBeVisible()
})

test.describe("with a touch screen", () => {
  test.use({ hasTouch: true })

  test("a tap on a choice right after a person enters a limit applies the limit and the choice", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 950 })
    await openScreen(page, "/patients")
    await page.getByLabel("Age: from").fill("30")
    expect(await scrolledDown(paneScroller(page, "Conditions"))).toBe(0)
    await condition(page, "Sex").getByRole("checkbox", { name: "Female", exact: true }).tap()
    await expect.poll(() => queryOf(page)).toBe("?v.sex=Female&min.age=30")
    await expect.poll(() => chipTexts(page)).toEqual(["Sex: Female", "Age: from 30"])
  })

  test("a limit that a person applies after a touch that scrolls the pane has its chip", async ({ page }) => {
    await openScreen(page, "/patients")
    await page.getByLabel("Age: from").fill("30")
    // Playwright has no touch that moves. The browser ends such a touch as a press when the scroll starts.
    const pane = paneScroller(page, "Conditions")
    const box = await pane.boundingBox()
    if (box === null) throw new Error("The pane is not in sight.")
    const [x, y] = [box.x + 20, box.y + box.height - 20]
    const before = await scrolledDown(pane)
    const touches = await page.context().newCDPSession(page)
    await touches.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
    for (let step = 1; step <= 10; step++) await touches.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 20 }] })
    await touches.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect.poll(() => scrolledDown(pane)).toBeGreaterThan(before)

    await page.keyboard.press("Enter")
    await expect.poll(() => queryOf(page)).toBe("?min.age=30")
    await expect.poll(() => chipTexts(page)).toEqual(["Age: from 30"])
  })
})

test("the chips change during a press with the right button of the mouse, which chooses nothing", async ({ page }) => {
  await openScreen(page, "/patients")
  await page.getByLabel("Age: from").fill("30")
  await conditionsPane(page).getByRole("heading", { name: "Conditions" }).hover()
  // The browser can open a menu at the press, and the page then gets no end of the press.
  await page.mouse.down({ button: "right" })
  await page.getByLabel("Age: from").press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?min.age=30")
  await expect.poll(() => chipTexts(page)).toEqual(["Age: from 30"])
})

test("a limit that a person enters with the keyboard has its chip after the focus leaves the input", async ({ page }) => {
  await openScreen(page, "/patients")
  await page.getByLabel("Age: from").fill("30")
  await page.keyboard.press("Tab")
  await expect.poll(() => chipTexts(page)).toEqual(["Age: from 30"])
})

test("the digits that a person enters in the upper limit stay in the input while the page shows the search for the lower limit", async ({ page }) => {
  // The page needs time for the rows of a large table, and the person enters the upper limit in this time.
  await openScreen(page, "/patients?p.size=100")
  await page.getByLabel("Age: from").focus()
  await page.keyboard.type("20")
  await page.keyboard.press("Tab")
  await page.keyboard.type("45")
  await expect(page.getByLabel("Age: to")).toHaveValue("45")
  // The page has the result of the lower limit.
  await expect.poll(() => queryOf(page)).toContain("min.age=20")
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true")
  await expect(page.getByLabel("Age: to")).toHaveValue("45")
  await page.keyboard.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?min.age=20&max.age=45&p.size=100")
})

test("the digits that a person enters in one limit stay in the input after the URL changes the other limit", async ({ page }) => {
  await openScreen(page, "/patients")
  await page.getByLabel("Age: from").fill("20")
  await page.getByLabel("Age: from").press("Enter")
  await expect(page).toHaveURL(/\/patients\?min\.age=20$/)
  const to = page.getByLabel("Age: to")
  await to.pressSequentially("45")
  // The step back of the browser changes the lower limit, and the focus stays in the input of the upper limit.
  await page.goBack()
  await expect(page).toHaveURL(/\/patients$/)
  await expectCounts(page, conditions())
  await expect(page.getByLabel("Age: from")).toHaveValue("")
  await expect(to).toHaveValue("45")
  await to.press("Enter")
  await expect(page).toHaveURL(/\/patients\?max\.age=45$/)
})

test("two presses on two choices in a short time on a slow computer select the two choices", async ({ page }) => {
  await openScreen(page, "/patients?p.size=100")
  const choices = condition(page, "Sex").getByRole("checkbox")
  await choices.nth(1).scrollIntoViewIfNeeded()
  const [female, male] = [await choices.nth(0).boundingBox(), await choices.nth(1).boundingBox()]
  if (female === null || male === null) throw new Error("The choices are not in sight.")
  const slow = await page.context().newCDPSession(page)
  await slow.send("Emulation.setCPUThrottlingRate", { rate: 4 })
  // The test does not wait for the page between the two presses, as a person.
  const first = page.mouse.click(female.x + 20, female.y + female.height / 2)
  await page.waitForTimeout(50)
  await page.mouse.click(male.x + 20, male.y + male.height / 2)
  await first
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Female&v.sex=Male&p.size=100")
})

test("a field with many values lists no value at first, and finds the values that contain the text of the input", async ({ page }) => {
  const found = (text: string, searched: Conditions = conditions()) => expectedFieldValues(SAMPLES, "samples", searched, "patientId", { contains: text, limit: LISTED })
  const asChoices = (values: { value: string, count: number }[], selected: readonly string[] = []): Choice[] => values.map((item) => ({ text: item.value, count: count(item.count), checked: selected.includes(item.value) }))
  const few = found("abc")
  expect(few.total).toBeGreaterThan(1)
  expect(few.total).toBeLessThanOrEqual(LISTED)
  const many = found("a")
  expect(many.total).toBeGreaterThan(LISTED)

  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await expect.poll(() => choicesOf(aid)).toEqual([])

  // The search does not compare the case of the ASCII letters, and does not use the spaces around the text.
  await input.fill(" ABC ")
  await expect(list.getByRole("checkbox")).toHaveCount(few.total)
  await expect.poll(() => choicesOf(list)).toEqual(asChoices(few.values))
  await expect(aid.getByRole("status")).toHaveText("")

  // While the answer for another text is on its way, the pane does not show the values of the text from before.
  await page.route((url) => url.pathname === "/values" && url.searchParams.get("text") === "abcd", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await Promise.all([
    page.waitForRequest((request) => new URL(request.url()).searchParams.get("text") === "abcd"),
    input.fill("abcd"),
  ])
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect(list).toHaveCount(0)

  // The pane ends the request that is on its way, and does not tell that the request failed.
  await input.fill("a")
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect(list.getByRole("checkbox")).toHaveCount(LISTED)
  await expect.poll(() => choicesOf(list)).toEqual(asChoices(many.values))
  await expect(aid.getByRole("status")).toHaveText(`The list shows the first ${LISTED} of ${count(many.total)} values. Enter more text to find a value.`)

  await input.fill("no such id")
  await expect(aid.getByRole("status")).toHaveText("No value contains \"no such id\".")
  await expect.poll(() => choicesOf(aid)).toEqual([])

  // A found value joins the condition, and stays in the pane after the text is gone.
  const picked = few.values[1]?.value ?? ""
  const withPicked = conditions({ values: [{ field: "patientId", values: [picked], noValue: false }] })
  await input.fill("abc")
  await list.getByRole("checkbox", { name: picked }).click()
  await expect(page).toHaveURL(new RegExp(`/samples\\?v\\.patientId=${picked}$`))
  await expectCounts(page, withPicked)
  // The found value of the condition is in the pane one time, at its place in the found values.
  await expect.poll(() => choicesOf(aid)).toEqual(asChoices(few.values, [picked]))
  await input.fill("")
  await expect(list).toHaveCount(0)
  await expect.poll(() => choicesOf(aid)).toEqual(asChoices([{ value: picked, count: expectedCounts(SAMPLES, "samples", withPicked).samples }], [picked]))
})

test("the Conditions pane tells that the values are not available if the web server does not return the values", async ({ page }) => {
  let answer: "failure" | "noData" = "failure"
  await page.route((url) => url.pathname === "/values", async (route) => {
    // An answer that is not an answer of the app, and the answer of the app without data.
    if (answer === "failure") await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
    else await route.fulfill({ status: 503, json: { status: "missing" } })
  })
  // The view opens again for each answer, so that the pane does not show the message of the answer from before.
  for (const kind of ["failure", "noData"] as const) {
    answer = kind
    await openScreen(page, "/samples")
    const aid = condition(page, "AID")
    // The text is in the page also while it is empty.
    await expect(aid.getByRole("status")).toHaveText("")
    await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("abc")
    await expect(aid.getByRole("status")).toHaveText("The web server did not return the values. Reload the page.")
    await expect.poll(() => choicesOf(aid)).toEqual([])
  }
})

test("the text about values that are not available leaves the pane after a person enters another text", async ({ page }) => {
  let requests = 0
  await page.route((url) => url.pathname === "/values", async (route) => {
    requests += 1
    if (requests === 1) {
      await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
      return
    }
    // The answer for the second text arrives late, so that the test sees the pane during the wait.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  await input.fill("abc")
  await expect(aid.getByRole("status")).toHaveText("The web server did not return the values. Reload the page.")

  await input.fill("ab")
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  await expect.poll(() => requests).toBe(2)
  // The pane waits for the answer, and does not repeat the text of the request that failed.
  await expect(aid.getByRole("status")).toHaveText("Searching…")
  const found = expectedFieldValues(SAMPLES, "samples", conditions(), "patientId", { contains: "ab", limit: LISTED })
  expect(found.values.length).toBeGreaterThan(0)
  await expect(page.getByRole("list", { name: "Values of AID that contain the text" }).getByRole("checkbox")).toHaveCount(found.values.length)
  await expect(aid.getByText("The values are not available.")).toHaveCount(0)
})

test("the pane does not keep the found values of the conditions before if the web server does not return the values of the changed conditions", async ({ page }) => {
  await page.route((url) => url.pathname === "/values" && url.search.includes("v.sex"), async (route) => {
    await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
  })
  await openScreen(page, "/samples")
  const aid = condition(page, "AID")
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("ab")
  await expect(list.getByRole("checkbox").first()).toBeVisible()

  // The counts of the found values belong to the conditions before the change.
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male$/)
  await expect(aid.getByRole("status")).toHaveText("The web server did not return the values. Reload the page.")
  await expect(list).toHaveCount(0)
})

test("the counts of the found values use the conditions of the other fields, also after the conditions change", async ({ page }) => {
  const found = (searched: Conditions) => expectedFieldValues(SAMPLES, "patients", searched, "patientId", { contains: "abc", limit: LISTED })
    .values.map((item) => ({ text: item.value, count: count(item.count), checked: false }))
  expect(found(MALE)).not.toEqual(found(conditions()))

  await openScreen(page, "/patients")
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await page.getByRole("searchbox", { name: "Find a value of AID" }).fill("abc")
  await expect(list.getByRole("checkbox")).toHaveCount(found(conditions()).length)
  await expect.poll(() => choicesOf(list)).toEqual(found(conditions()))

  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?v\.sex=Male$/)
  await expect.poll(() => choicesOf(list)).toEqual(found(MALE))
  await expect(page.getByRole("searchbox", { name: "Find a value of AID" })).toHaveValue("abc")
})

test("a second change before the result of the first change arrives keeps the first change", async ({ page }) => {
  const both: Conditions = { ...MALE, ranges: [{ field: "age", min: 20, max: null }] }
  // The result of the first change arrives late.
  await page.route((url) => url.pathname === "/result/samples" && url.search.includes("min.age=20") && !url.search.includes("v.sex"), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await openScreen(page, "/samples")
  await page.getByLabel("Age: from").fill("20")
  await page.getByLabel("Age: from").press("Enter")
  // The chips of the conditions show the change before the result arrives.
  await expect.poll(() => chipTexts(page)).toEqual(["Age: from 20"])
  expect(queryOf(page)).toBe("")

  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&min\.age=20$/)
  await expectCounts(page, both)
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male", "Age: from 20"])
})

test("a lower limit after the upper limit shows a message and does not search", async ({ page }) => {
  await openScreen(page, "/patients?v.sex=Male")
  const age = condition(page, "Age")
  await page.getByLabel("Age: from").fill("60")
  await page.getByLabel("Age: from").press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&min.age=60")
  const to = page.getByLabel("Age: to")
  await to.fill("30")
  await to.press("Enter")
  await expect(age.getByRole("alert")).toHaveText("The number in \"from\" is larger than the number in \"to\".")
  await expect(to).toHaveAttribute("aria-invalid", "true")
  await expect(page.getByLabel("Age: from")).toHaveAttribute("aria-invalid", "true")
  await expect(to).toHaveAccessibleDescription("The number in \"from\" is larger than the number in \"to\".")
  // Longer than a search.
  await page.waitForTimeout(500)
  expect(queryOf(page)).toBe("?v.sex=Male&min.age=60")
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male", "Age: from 60"])

  // A range in the order of its limits removes the message, and searches.
  await to.fill("70")
  await to.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&min.age=60&max.age=70")
  await expect(age.getByRole("alert")).toHaveCount(0)

  // Two equal limits are a range of one number.
  await to.fill("60")
  await to.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&min.age=60&max.age=60")
  await expect(age.getByRole("alert")).toHaveCount(0)
  await to.fill("70")
  await to.press("Enter")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&min.age=60&max.age=70")

  // Two whole days in the wrong order show the message without a key, because a person chooses a day in the calendar of the browser.
  const date = condition(page, "Sampling date")
  await page.getByLabel("Sampling date: from").fill("2024-01-01")
  await expect.poll(() => queryOf(page)).toBe("?v.sex=Male&min.age=60&max.age=70&min.samplingDate=2024-01-01")
  await page.getByLabel("Sampling date: to").fill("2020-01-01")
  await expect(date.getByRole("alert")).toHaveText("The date in \"from\" is after the date in \"to\".")
  // Longer than the wait of a date.
  await page.waitForTimeout(1000)
  expect(queryOf(page)).toBe("?v.sex=Male&min.age=60&max.age=70&min.samplingDate=2024-01-01")
})

test("the Enter key in the input that finds values chooses the only found value", async ({ page }) => {
  const [first] = SAMPLES
  const id = first?.patientId ?? ""
  await openScreen(page, "/samples")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  // More than one value has the text, so the Enter key chooses no value.
  await input.fill("a")
  await expect(list.getByRole("checkbox")).toHaveCount(LISTED)
  await input.press("Enter")
  await page.waitForTimeout(300)
  expect(queryOf(page)).toBe("")

  await input.fill(id)
  await expect(list.getByRole("checkbox")).toHaveCount(1)
  await input.press("Enter")
  await expect.poll(() => queryOf(page)).toBe(`?v.patientId=${id}`)
  await expectCounts(page, conditions({ values: [{ field: "patientId", values: [id], noValue: false }] }))

  // The value is in the condition already, so another press of the key does not ask for the same result.
  let asked = 0
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") asked += 1
  })
  await expect(list.getByRole("checkbox")).toBeChecked()
  await input.press("Enter")
  await page.waitForTimeout(500)
  expect(asked).toBe(0)
  expect(queryOf(page)).toBe(`?v.patientId=${id}`)
})

test("the Enter key that confirms the text of an input method does not choose the only found value", async ({ page }) => {
  const id = SAMPLES[0]?.patientId ?? ""
  await openScreen(page, "/samples")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  await input.focus()
  const keys = await page.context().newCDPSession(page)
  // The browser has the text of the input method in the input before the person confirms the text.
  await keys.send("Input.imeSetComposition", { text: id, selectionStart: id.length, selectionEnd: id.length })
  await expect(page.getByRole("list", { name: "Values of AID that contain the text" }).getByRole("checkbox")).toHaveCount(1)
  await keys.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 229 })
  await keys.send("Input.insertText", { text: id })
  await page.waitForTimeout(500)
  expect(queryOf(page)).toBe("")
  // The next Enter key chooses the value.
  await input.press("Enter")
  await expect.poll(() => queryOf(page)).toBe(`?v.patientId=${id}`)
})

test("the Enter key right after a person enters a whole id chooses the value after the pane finds the value", async ({ page }) => {
  const id = SAMPLES[0]?.patientId ?? ""
  await openScreen(page, "/samples")
  const input = page.getByRole("searchbox", { name: "Find a value of AID" })
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  await input.fill(id)
  await input.press("Enter")
  await expect.poll(() => queryOf(page)).toBe(`?v.patientId=${id}`)

  // The Enter key does not hold for another text that a person enters after the key.
  await openScreen(page, "/samples")
  await input.fill("a")
  await input.press("Enter")
  await input.fill(id)
  await expect(list.getByRole("checkbox")).toHaveCount(1)
  await page.waitForTimeout(500)
  expect(queryOf(page)).toBe("")
})

test("the message of a wrong order leaves after a person removes the condition of the range", async ({ page }) => {
  await openScreen(page, "/patients?min.age=60")
  const age = condition(page, "Age")
  await page.getByLabel("Age: to").fill("30")
  await page.getByLabel("Age: to").press("Enter")
  await expect(age.getByRole("alert")).toHaveCount(1)
  await page.getByRole("link", { name: "Remove the condition of Age", exact: true }).click()
  await expect(page.getByLabel("Age: from")).toHaveValue("")
  await expect(age.getByRole("alert")).toHaveCount(0)
})

test("a range whose limits a person entered in the wrong order stays removed after a person removes its condition", async ({ page }) => {
  const range = condition(page, "Sampling date")
  const from = page.getByLabel("Sampling date: from")
  const to = page.getByLabel("Sampling date: to")
  const removals: [string, () => Promise<unknown>][] = [
    ["the chip", () => chip(page, "Sampling date").click()],
    ["the link for no range", () => range.getByRole("link", { name: "All", exact: true }).click()],
    ["the step back of the browser", () => page.goBack()],
  ]
  for (const [name, remove] of removals) {
    await openScreen(page, "/patients")
    await from.fill("2024-01-01")
    await expect.poll(() => queryOf(page), name).toBe("?min.samplingDate=2024-01-01")
    await to.fill("2020-01-01")
    await expect(range.getByRole("alert"), name).toHaveCount(1)
    await remove()
    await expect.poll(() => queryOf(page), name).toBe("")
    // Longer than the wait of a date.
    await page.waitForTimeout(1000)
    expect(queryOf(page), name).toBe("")
    await expect(from, name).toHaveValue("")
    await expect(to, name).toHaveValue("")
    await expect(range.getByRole("alert"), name).toHaveCount(0)
  }
})

test("a period empties an upper limit that was before the lower limit, and removes the message", async ({ page }) => {
  await openScreen(page, "/patients?min.samplingDate=2024-01-01")
  const range = condition(page, "Sampling date")
  await page.getByLabel("Sampling date: to").fill("2020-01-01")
  await expect(range.getByRole("alert")).toHaveCount(1)
  await range.getByRole("link", { name: "1 year", exact: true }).click()
  await expect.poll(() => queryOf(page)).toMatch(/^\?min\.samplingDate=(?!2024-01-01)[0-9-]+$/)
  await expect(page.getByLabel("Sampling date: to")).toHaveValue("")
  await expect(range.getByRole("alert")).toHaveCount(0)
})

test("the two inputs of an integer are empty after a person entered the limits in the wrong order and removes the condition", async ({ page }) => {
  await openScreen(page, "/patients?min.age=60")
  await page.getByLabel("Age: to").fill("30")
  await page.getByLabel("Age: to").press("Enter")
  await expect(condition(page, "Age").getByRole("alert")).toHaveCount(1)
  await chip(page, "Age").click()
  await expect.poll(() => queryOf(page)).toBe("")
  await expect(page.getByLabel("Age: from")).toHaveValue("")
  await expect(page.getByLabel("Age: to")).toHaveValue("")
  // The focus that passes through the input does not search.
  await page.getByLabel("Age: to").focus()
  await page.keyboard.press("Tab")
  await page.waitForTimeout(500)
  expect(queryOf(page)).toBe("")
})
