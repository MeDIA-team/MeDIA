import { expect, test, type Page } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedCounts, expectedFieldValues, expectedMatchingIds } from "../../app/search/_model"
import type { Conditions } from "../../app/search/conditions"

import { ALL_PATIENTS, ALL_SAMPLES, SAMPLES, count } from "./_data"
import { chipTexts, choicesOf, clearAll, columnTexts, condition, expectCounts, openScreen, pageBox, pageLink, rowBox, rowStates, selectedPatientsCount, selectionBar, shownRows, storeSelection, storedSelection, viewLink } from "./_screen"

const MALE: Conditions = conditions({ values: [{ field: "sex", values: ["Male"], noValue: false }] })

/** The ids of the patients that match the conditions, in the order of the Patients view. */
function patientIds(searched: Conditions = conditions()): string[] {
  return expectedMatchingIds(SAMPLES, "patients", searched)
}

/** The ids of the samples that match the conditions, in the order of the Samples view. */
function sampleIds(searched: Conditions): string[] {
  return expectedMatchingIds(SAMPLES, "samples", searched)
}

/** The conditions with the condition on the selected patients. */
function ofPatients(ids: readonly string[], searched: Conditions = conditions()): Conditions {
  return { ...searched, selectedPatients: ids }
}

/**
 * Waits until the view has the number of selected rows, in the line above the table.
 *
 * @param notMatching The number of the selected rows that do not match the conditions of the view.
 */
async function expectSelected(page: Page, view: "patients" | "samples", selected: number, notMatching = 0): Promise<void> {
  const unit = view === "patients" ? "patient" : "sample"
  const others = notMatching === 0 ? "" : ` (${count(notMatching)} ${notMatching === 1 ? "does" : "do"} not match the conditions)`
  await expect(selectionBar(page, view).getByRole("status")).toHaveText(`${count(selected)} ${selected === 1 ? unit : `${unit}s`} selected${others}`)
}

/** The bodies of the requests for the result of a view, from the time of the call. */
function resultBodies(page: Page, view: "patients" | "samples"): unknown[] {
  const bodies: unknown[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `/result/${view}`) bodies.push(request.postDataJSON())
  })
  return bodies
}

const ALL = patientIds()
/** The patients of the first page of the Patients view without a condition. */
const FIRST_PAGE = ALL.slice(0, 30)
const MALE_PATIENTS = patientIds(MALE)

test("a press on the checkbox of a row selects the patient, and the selected patients stay after the page opens again and in the other view", async ({ page }) => {
  const [first = "", , third = ""] = FIRST_PAGE
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  await expectSelected(page, "patients", 0)
  // The button that selects all rows has the number of rows that match the conditions.
  await expect(bar.getByRole("button")).toHaveText([`Select all ${count(ALL_PATIENTS)}`])
  await expect(bar.getByRole("link")).toHaveCount(0)
  // The checkbox of a row is the first cell of the row, and the rows are in the order of the patient ids.
  expect(await page.locator("tbody tr td:first-child").getByRole("checkbox").evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")))).toEqual(FIRST_PAGE.map((id) => `Select the patient ${id}`))

  await rowBox(page, "patients", third).click()
  await rowBox(page, "patients", first).click()
  await expectSelected(page, "patients", 2)
  await expect.poll(() => rowStates(page)).toEqual(FIRST_PAGE.map((id) => id === first || id === third))
  await expect.poll(() => storedSelection(page, "patients")).toEqual([third, first])
  // The buttons tell that they are about the selected rows, because the Conditions pane also has a button that exports rows.
  await expect(bar.getByRole("button")).toHaveText([`Select all ${count(ALL_PATIENTS)}`, "Clear selection", "Export TSV (2 selected)"])
  await expect(bar.getByRole("button", { name: "Clear selection", exact: true })).toHaveCount(1)
  await expect(bar.getByRole("button", { name: "Export TSV (2 selected patients)", exact: true })).toHaveCount(1)
  await expect(bar.getByRole("link")).toHaveText(["Show samples"])

  // A second press removes the patient.
  await rowBox(page, "patients", third).click()
  await expectSelected(page, "patients", 1)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([first])

  await openScreen(page, "/patients")
  await expectSelected(page, "patients", 1)
  await expect(rowBox(page, "patients", first)).toBeChecked()
  await expect(rowBox(page, "patients", third)).not.toBeChecked()

  // The Samples view has the same selected patients, and its own selected rows.
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await expect(selectedPatientsCount(page)).toHaveText("1")
  await expectSelected(page, "samples", 0)
  await expect.poll(() => rowStates(page)).toEqual(Array.from({ length: 30 }, () => false))
})

test("the checkbox of the header selects the rows of the page, is mixed for a part of the rows, and removes the rows of the page after it is on", async ({ page }) => {
  const firstPage = ALL.slice(0, 10)
  const secondPage = ALL.slice(10, 20)
  await openScreen(page, "/patients?p.size=10")
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "false")

  await pageBox(page).click()
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "true")
  await expectSelected(page, "patients", 10)
  await expect.poll(() => rowStates(page)).toEqual(firstPage.map(() => true))
  await expect.poll(() => storedSelection(page, "patients")).toEqual(firstPage)

  // The rows of another page are not selected.
  await pageLink(page, "next").click()
  await expect(shownRows(page)).toHaveText(`11–20 / ${count(ALL_PATIENTS)}`)
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "false")
  await expect.poll(() => rowStates(page)).toEqual(secondPage.map(() => false))
  await expectSelected(page, "patients", 10)

  await rowBox(page, "patients", secondPage[4] ?? "").click()
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "mixed")
  await expectSelected(page, "patients", 11)

  // A press on a mixed checkbox selects every row of the page.
  await pageBox(page).click()
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "true")
  await expectSelected(page, "patients", 20)
  expect(new Set(await storedSelection(page, "patients"))).toEqual(new Set([...firstPage, ...secondPage]))

  // A press on a checkbox that is on removes the rows of the page, and no row of another page.
  await pageBox(page).click()
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "false")
  await expectSelected(page, "patients", 10)
  await expect.poll(() => storedSelection(page, "patients")).toEqual(firstPage)
})

test("Select all adds every patient that matches the conditions, also of the other pages, to the selected patients, and keeps a selected patient that does not match", async ({ page }) => {
  const other = FIRST_PAGE.find((id) => !MALE_PATIENTS.includes(id)) ?? ""
  expect(other).not.toBe("")
  expect(MALE_PATIENTS.length).toBeGreaterThan(30)

  await openScreen(page, "/patients")
  await rowBox(page, "patients", other).click()
  await expectSelected(page, "patients", 1)

  await openScreen(page, "/patients?v.sex=Male&p.page=2")
  // The selected patient does not match the condition, and still counts.
  await expectSelected(page, "patients", 1, 1)
  // The number of the button is the number of matching patients of every page, and not of the page or of the selected patients.
  await expect(selectionBar(page, "patients").getByRole("button", { name: "Select all" })).toHaveText(`Select all ${count(MALE_PATIENTS.length)}`)
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/matching-ids/patients"),
    selectionBar(page, "patients").getByRole("button", { name: "Select all" }).click(),
  ])
  expect(request.method()).toBe("POST")
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?v.sex=Male")
  expect(request.postDataJSON()).toEqual({ selectedPatients: [] })

  await expectSelected(page, "patients", MALE_PATIENTS.length + 1, 1)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([other, ...MALE_PATIENTS])
  await expect.poll(() => rowStates(page)).toEqual(Array.from({ length: 30 }, () => true))
  await expect(pageBox(page)).toHaveAttribute("aria-checked", "true")
})

test("Select all selects every patient of the data, the Samples view shows the samples of all selected patients, and Select all selects every sample", async ({ page }) => {
  const samples = sampleIds(conditions())
  expect(ALL).toHaveLength(ALL_PATIENTS)
  expect(samples).toHaveLength(ALL_SAMPLES)

  await openScreen(page, "/patients")
  await selectionBar(page, "patients").getByRole("button", { name: "Select all" }).click()
  await expectSelected(page, "patients", ALL_PATIENTS)
  await expect.poll(() => storedSelection(page, "patients")).toEqual(ALL)

  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/result/samples"),
    selectionBar(page, "patients").getByRole("link", { name: "Show samples of the selected patients", exact: true }).click(),
  ])
  await expect(page).toHaveURL(/\/samples\?selected=1$/)
  // The body of the request has the id of every selected patient.
  expect(request.postDataJSON()).toMatchObject({ selectedPatients: ALL })
  await expectCounts(page, ofPatients(ALL))
  await expect(page.getByText(`${count(ALL_SAMPLES)} / ${count(ALL_SAMPLES)} samples`)).toBeVisible()
  await expect.poll(() => chipTexts(page)).toEqual([`Selected patients: ${count(ALL_PATIENTS)}`])
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(samples.slice(0, 30))

  await selectionBar(page, "samples").getByRole("button", { name: "Select all" }).click()
  await expectSelected(page, "samples", ALL_SAMPLES)
  await expect.poll(() => storedSelection(page, "samples")).toEqual(samples)
  await expect.poll(() => rowStates(page)).toEqual(Array.from({ length: 30 }, () => true))

  // The two selections stay after the page opens again.
  await openScreen(page, "/samples?selected=1&s.page=2")
  await expectSelected(page, "samples", ALL_SAMPLES)
  await expectCounts(page, ofPatients(ALL))
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(samples.slice(30, 60))
  await expect.poll(() => rowStates(page)).toEqual(Array.from({ length: 30 }, () => true))
})

test("Undo returns to the selected patients from before Select all and from before Clear selection, and the offer ends after another change", async ({ page }) => {
  const [first = "", second = "", third = ""] = MALE_PATIENTS
  await openScreen(page, "/patients?v.sex=Male")
  const bar = selectionBar(page, "patients")
  const undo = bar.getByRole("button", { name: "Undo" })
  await rowBox(page, "patients", second).click()
  await rowBox(page, "patients", first).click()
  await expectSelected(page, "patients", 2)
  // A press on the checkbox of a row is not a change of many rows.
  await expect(undo).toHaveCount(0)

  await bar.getByRole("button", { name: "Select all" }).click()
  await expectSelected(page, "patients", MALE_PATIENTS.length)
  await undo.click()
  await expectSelected(page, "patients", 2)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([second, first])
  await expect(undo).toHaveCount(0)

  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "patients", 0)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([])
  await expect.poll(() => rowStates(page)).toEqual(Array.from({ length: 30 }, () => false))
  await expect(bar.getByRole("button")).toHaveText([`Select all ${count(MALE_PATIENTS.length)}`, "Undo"])
  await undo.click()
  await expectSelected(page, "patients", 2)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([second, first])

  // Another change of the selected patients ends the offer, also if a second change returns to the same selected patients.
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expect(undo).toBeVisible()
  await rowBox(page, "patients", third).click()
  await expectSelected(page, "patients", 1)
  await expect(undo).toHaveCount(0)
  await rowBox(page, "patients", third).click()
  await expectSelected(page, "patients", 0)
  await expect(undo).toHaveCount(0)
  await rowBox(page, "patients", third).click()
  await expectSelected(page, "patients", 1)

  // A change of the conditions keeps the offer, and a move to the other view ends the offer.
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/patients$/)
  await expect(undo).toBeVisible()
  await viewLink(page, "Samples").click()
  await expect(viewLink(page, "Samples")).toHaveAttribute("aria-current", "page")
  await viewLink(page, "Patients").click()
  await expect(viewLink(page, "Patients")).toHaveAttribute("aria-current", "page")
  await expectSelected(page, "patients", 0)
  await expect(undo).toHaveCount(0)
})

test("a second Select all that adds no patient keeps the offer of Undo, and Undo returns to the selected patients from before the first Select all", async ({ page }) => {
  const [first = ""] = FIRST_PAGE
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  const selectAll = bar.getByRole("button", { name: "Select all" })
  const undo = bar.getByRole("button", { name: "Undo" })
  await rowBox(page, "patients", first).click()
  await selectAll.click()
  await expectSelected(page, "patients", ALL_PATIENTS)
  await expect(undo).toBeVisible()

  await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === "/matching-ids/patients"),
    selectAll.click(),
  ])
  await expect(selectAll).not.toHaveAttribute("aria-busy")
  await expectSelected(page, "patients", ALL_PATIENTS)
  await undo.click({ timeout: 2000 })
  await expect.poll(() => storedSelection(page, "patients")).toEqual([first])
})

test("a change that the browser does not store keeps the offer of Undo", async ({ page }) => {
  const [first = "", second = ""] = FIRST_PAGE
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  const undo = bar.getByRole("button", { name: "Undo" })
  await rowBox(page, "patients", first).click()
  await bar.getByRole("button", { name: "Select all" }).click()
  await expectSelected(page, "patients", ALL_PATIENTS)
  // A full storage refuses the next write.
  await page.evaluate(() => {
    const write = Object.getOwnPropertyDescriptor(Storage.prototype, "setItem") ?? {}
    Storage.prototype.setItem = () => {
      Object.defineProperty(Storage.prototype, "setItem", write)
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
    }
  })
  await rowBox(page, "patients", second).click()
  await expect(bar.getByRole("alert")).toBeVisible()
  await expectSelected(page, "patients", ALL_PATIENTS)
  await undo.click({ timeout: 2000 })
  await expect.poll(() => storedSelection(page, "patients")).toEqual([first])
})

test("the button of the Patients view opens the samples of the selected patients with the other conditions, and the Samples view shows the condition and removes the condition", async ({ page }) => {
  const picked = [MALE_PATIENTS[3] ?? "", MALE_PATIENTS[0] ?? ""]
  const searched = ofPatients(picked, MALE)
  expect(expectedCounts(SAMPLES, "samples", searched).samples).toBeGreaterThan(1)

  await openScreen(page, "/patients?v.sex=Male&p.size=10&s.page=2")
  for (const id of picked) await rowBox(page, "patients", id).click()
  await expectSelected(page, "patients", 2)
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/result/samples"),
    selectionBar(page, "patients").getByRole("link", { name: "Show samples of the selected patients", exact: true }).click(),
  ])
  // The samples of other patients are on other pages, so the table starts at the first page.
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&selected=1&p\.size=10$/)
  expect(request.postDataJSON()).toMatchObject({ selectedPatients: picked })

  await expectCounts(page, searched)
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(searched))
  await expect.poll(() => chipTexts(page)).toEqual(["Selected patients: 2", "Sex: Male"])
  const pane = condition(page, "Selected patients")
  await expect(pane).toContainText("Selected patients2")
  await expect.poll(() => choicesOf(pane)).toEqual([{ text: "Only the samples of the selected patients", count: "", checked: true }])
  // The counts next to the values count the samples of the selected patients.
  const sex = expectedFieldValues(SAMPLES, "samples", searched, "sex", { contains: "", limit: 30 })
  await expect.poll(async () => (await choicesOf(condition(page, "Sex"))).slice(0, 2)).toEqual(sex.values.map((item) => ({ text: item.value, count: count(item.count), checked: item.value === "Male" })))
  // The Samples view has no link to itself.
  await expect(selectionBar(page, "samples").getByRole("link")).toHaveCount(0)

  // The chip of the condition removes only this condition.
  await page.getByRole("link", { name: "Remove the condition of Selected patients" }).click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&p\.size=10$/)
  await expectCounts(page, MALE)
  await expect.poll(() => chipTexts(page)).toEqual(["Sex: Male"])
  await expect.poll(() => choicesOf(pane)).toEqual([{ text: "Only the samples of the selected patients", count: "", checked: false }])

  // The choice of the Conditions pane makes the condition active again.
  await pane.getByRole("checkbox").click()
  await expect(page).toHaveURL(/\/samples\?v\.sex=Male&selected=1&p\.size=10$/)
  await expectCounts(page, searched)

  // "Clear all" removes the condition, and keeps the selected patients.
  await clearAll(page).click()
  await expect(page).toHaveURL(/\/samples\?p\.size=10$/)
  await expectCounts(page, conditions())
  await expect(selectedPatientsCount(page)).toHaveText("2")
  await expect.poll(() => storedSelection(page, "patients")).toEqual(picked)
})

test("the Samples view tells how many samples of the selected patients match the other conditions, only while the condition on the selected patients and another condition are active", async ({ page }) => {
  const picked = MALE_PATIENTS.slice(0, 4)
  const searched = ofPatients(picked, conditions({ dataTypes: { ids: ["microbiome"], mode: "sample" } }))
  const [left, all] = [sampleIds(searched).length, sampleIds(ofPatients(picked)).length]
  expect(left).toBeGreaterThan(1)
  expect(left).toBeLessThan(all)
  const pane = condition(page, "Selected patients")
  const note = pane.getByText("of the selected patients match the other conditions.")

  await openScreen(page, "/patients")
  await storeSelection(page, "patients", picked)
  await openScreen(page, "/samples?dt=microbiome&selected=1")
  await expectCounts(page, searched)
  await expect(note).toHaveText(`${count(left)} of ${count(all)} samples of the selected patients match the other conditions.`)

  // Without the other condition, the table has every sample of the selected patients.
  await page.getByRole("link", { name: "Remove the condition of Data type", exact: true }).click()
  await expectCounts(page, ofPatients(picked))
  await expect(note).toHaveCount(0)

  // Without the condition on the selected patients, the table has the samples of other patients.
  await openScreen(page, "/samples?dt=microbiome")
  await expect(pane).toBeVisible()
  await expect(note).toHaveCount(0)
})

test("the condition on the selected patients matches no sample without a selected patient, and the Patients view does not have the condition", async ({ page }) => {
  await openScreen(page, "/samples?selected=1")
  await expectCounts(page, ofPatients([]))
  await expect(page.getByText("0 / ")).toHaveCount(2)
  await expect(page.getByText("No patient is selected, so no sample matches the condition on the selected patients. Select patients in the Patients view, or remove the condition.")).toBeVisible()
  await expect.poll(() => chipTexts(page)).toEqual(["Selected patients: 0"])
  await expect(page.locator("tbody tr")).toHaveCount(0)
  // Without a matching sample, the view has no row to select.
  await expect(selectionBar(page, "samples").getByRole("button", { name: "Select all" })).toHaveText("Select all 0")
  await expect(selectionBar(page, "samples").getByRole("button", { name: "Select all" })).toBeDisabled()
  // The button tells why a person cannot press it, only while the pointer is on the button.
  const reason = selectionBar(page, "samples").locator("[role=tooltip]")
  await expect(reason).toBeHidden()
  await reason.locator("xpath=..").hover()
  await expect(reason).toBeVisible()
  await expect(reason).toHaveText("No sample matches the conditions, so there is no sample to select.")
  await page.getByRole("heading", { name: "Conditions" }).hover()
  await expect(reason).toBeHidden()

  // The Patients view has the same URL, and lists every patient.
  await viewLink(page, "Patients").click()
  await expect(page).toHaveURL(/\/patients\?selected=1$/)
  await expect(page.getByText(`${count(ALL_PATIENTS)} / ${count(ALL_PATIENTS)} patients`)).toBeVisible()
  await expect(page.getByRole("list", { name: "Applied conditions" })).toHaveCount(0)
  await expect(page.getByRole("complementary", { name: "Conditions" })).not.toContainText("Only the samples of the selected patients")

  // A selected patient gives the samples of the patient, after the view opens again.
  const [first = ""] = ALL
  await rowBox(page, "patients", first).click()
  await viewLink(page, "Samples").click()
  await expect(page).toHaveURL(/\/samples\?selected=1$/)
  await expectCounts(page, ofPatients([first]))
  const samples = sampleIds(ofPatients([first]))
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(samples)

  // The text tells of the selected patients, and not of the selected samples.
  const noPatient = page.getByText("No patient is selected, so no sample matches the condition on the selected patients.")
  const noSample = page.getByText("No sample matches the conditions.")
  // A patient is selected, and no sample of the patient matches the other condition.
  await openScreen(page, "/samples?selected=1&min.age=1000")
  await expect(noSample).toBeVisible()
  await expect(noPatient).toHaveCount(0)
  // No patient is selected, and a sample is selected.
  await storeSelection(page, "samples", samples.slice(0, 1))
  await page.evaluate(() => {
    window.localStorage.removeItem("media.selected.patients")
  })
  await openScreen(page, "/samples?selected=1")
  await expectSelected(page, "samples", 1, 1)
  await expect(noPatient).toBeVisible()
  await expect(noSample).toHaveCount(0)
})

test("the values that the Conditions pane finds have the counts of the samples of the selected patients", async ({ page }) => {
  const picked = [ALL[5] ?? "", ALL[1] ?? "", ALL[8] ?? ""]
  const text = (ALL[5] ?? "").slice(0, 2)
  const searched = ofPatients(picked)
  const found = expectedFieldValues(SAMPLES, "samples", searched, "patientId", { contains: text, limit: 30 })
  // Other patients have the text in their ids, and no sample of them matches.
  expect(found.values.filter((item) => item.count > 0).length).toBeGreaterThan(0)
  expect(found.values.filter((item) => item.count === 0).length).toBeGreaterThan(0)

  await openScreen(page, "/patients")
  await storeSelection(page, "patients", picked)
  await openScreen(page, "/samples?selected=1")
  const list = page.getByRole("list", { name: "Values of AID that contain the text" })
  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/values"),
    page.getByRole("searchbox", { name: "Find a value of AID" }).fill(text),
  ])
  expect(request.method()).toBe("POST")
  expect(request.postDataJSON()).toEqual({ selectedPatients: picked })
  await expect(list.getByRole("checkbox")).toHaveCount(found.values.length)
  await expect.poll(() => choicesOf(list)).toEqual(found.values.map((item) => ({ text: item.value, count: count(item.count), checked: false })))

  // Without the condition, the request has no ids, and the counts count every sample.
  const all = expectedFieldValues(SAMPLES, "samples", conditions(), "patientId", { contains: text, limit: 30 })
  const [second] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/values"),
    condition(page, "Selected patients").getByRole("checkbox").click(),
  ])
  expect(second.postDataJSON()).toEqual({ selectedPatients: [] })
  await expect.poll(() => choicesOf(list)).toEqual(all.values.map((item) => ({ text: item.value, count: count(item.count), checked: false })))
})

test("a change of the selected patients in another tab changes the samples of an open Samples view with the condition, and the number at the top of every view", async ({ page }) => {
  const [first = "", second = ""] = ALL
  await openScreen(page, "/patients")
  await storeSelection(page, "patients", [first])
  const bodies: unknown[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") bodies.push(request.postDataJSON())
  })
  await openScreen(page, "/samples?selected=1")
  await expectCounts(page, ofPatients([first]))

  // A Samples view without the condition does not depend on the selected patients.
  const without = await page.context().newPage()
  await openScreen(without, "/samples")
  const asked: string[] = []
  without.on("request", (request) => {
    if (new URL(request.url()).pathname === "/result/samples") asked.push(request.url())
  })

  const other = await page.context().newPage()
  await openScreen(other, "/patients")
  await rowBox(other, "patients", second).click()
  await expectSelected(other, "patients", 2)

  await expectCounts(page, ofPatients([first, second]))
  await expect.poll(() => columnTexts(page, "Sample ID")).toEqual(sampleIds(ofPatients([first, second])))
  await expect(selectedPatientsCount(page)).toHaveText("2")
  await expect.poll(() => chipTexts(page)).toEqual(["Selected patients: 2"])
  await expect(condition(page, "Selected patients")).toContainText("Selected patients2")

  // The view asked one time when the view opened, and one time after the change.
  expect(bodies).toEqual([{ columns: null, selectedPatients: [first], selectedRows: [] }, { columns: null, selectedPatients: [first, second], selectedRows: [] }])

  await expect(selectedPatientsCount(without)).toHaveText("2")
  await expectCounts(without, conditions())
  expect(asked).toEqual([])
  await other.close()
  await without.close()
})

test("the Samples view selects samples, and Select all adds the samples of the selected patients that match the conditions", async ({ page }) => {
  const patients = [ALL[2] ?? "", ALL[0] ?? ""]
  const searched = ofPatients(patients)
  const samples = sampleIds(searched)
  expect(samples.length).toBeGreaterThan(2)
  // A sample of another patient, which the view does not list.
  const hidden = sampleIds(ofPatients([ALL[4] ?? ""]))[0] ?? ""

  await openScreen(page, "/patients")
  await storeSelection(page, "patients", patients)
  await storeSelection(page, "samples", [hidden])
  await openScreen(page, "/samples?selected=1")
  await expectSelected(page, "samples", 1, 1)
  await expect.poll(() => rowStates(page)).toEqual(samples.map(() => false))

  await rowBox(page, "samples", samples[1] ?? "").click()
  await expectSelected(page, "samples", 2, 1)
  await expect.poll(() => rowStates(page)).toEqual(samples.map((_, index) => index === 1))
  // The selected samples are not a condition, and are not the selected patients.
  await expectCounts(page, searched)
  await expect(selectedPatientsCount(page)).toHaveText("2")
  await expect.poll(() => storedSelection(page, "patients")).toEqual(patients)

  const [request] = await Promise.all([
    page.waitForRequest((one) => new URL(one.url()).pathname === "/matching-ids/samples"),
    selectionBar(page, "samples").getByRole("button", { name: "Select all" }).click(),
  ])
  expect(decodeURIComponent(new URL(request.url()).search)).toBe("?selected=1")
  expect(request.postDataJSON()).toEqual({ selectedPatients: patients })
  await expectSelected(page, "samples", samples.length + 1, 1)
  await expect.poll(() => storedSelection(page, "samples")).toEqual([hidden, samples[1], ...samples.filter((_, index) => index !== 1)])
  await expect.poll(() => rowStates(page)).toEqual(samples.map(() => true))
  // The line of the selected samples has no link to the samples of the selected patients.
  await expect(selectionBar(page, "samples").getByRole("button")).toHaveText([`Select all ${count(samples.length)}`, "Clear selection", "Undo", `Export TSV (${count(samples.length + 1)} selected)`])
  await expect(selectionBar(page, "samples").getByRole("button", { name: `Export TSV (${count(samples.length + 1)} selected samples)`, exact: true })).toHaveCount(1)
  await expect(selectionBar(page, "samples").getByRole("link")).toHaveCount(0)

  await selectionBar(page, "samples").getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "samples", 0)
  // The selected patients stay.
  await expect(selectedPatientsCount(page)).toHaveText("2")
  await expectCounts(page, searched)
})

test("the selected rows do not change, and the view shows a message, if the browser does not store the selection", async ({ page }) => {
  // A full storage refuses a write.
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
    }
  })
  const [first = ""] = FIRST_PAGE
  const message = "The browser did not store the selection, so the selection did not change. The selection can be too large for the storage of the browser. Select fewer patients, or allow this site to store data in the browser."
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  await expect(bar.getByRole("alert")).toHaveCount(0)

  await rowBox(page, "patients", first).click()
  await expect(bar.getByRole("alert")).toHaveText(message)
  await expectSelected(page, "patients", 0)
  await expect(rowBox(page, "patients", first)).not.toBeChecked()

  await openScreen(page, "/patients")
  await expect(bar.getByRole("alert")).toHaveCount(0)
  await bar.getByRole("button", { name: "Select all" }).click()
  await expect(bar.getByRole("alert")).toHaveText(message)
  await expectSelected(page, "patients", 0)
  await expect(bar.getByRole("button", { name: "Undo" })).toHaveCount(0)
})

test("Select all waits for the matching rows, keeps a change of the selected rows during the wait, and tells if the web server does not return the rows", async ({ page }) => {
  const other = ALL.find((id) => !MALE_PATIENTS.includes(id)) ?? ""
  let answer: "late" | "failure" | "noData" = "failure"
  await page.route((url) => url.pathname === "/matching-ids/patients", async (route) => {
    if (answer === "failure") {
      await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
      return
    }
    if (answer === "noData") {
      // The answer of the app without data.
      await route.fulfill({ status: 503, json: { status: "missing" } })
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  const [first = ""] = MALE_PATIENTS
  await openScreen(page, "/patients?v.sex=Male")
  const bar = selectionBar(page, "patients")
  const selectAll = bar.getByRole("button", { name: "Select all" })
  await rowBox(page, "patients", first).click()

  await selectAll.click()
  await expect(bar.getByRole("alert")).toHaveText("The web server did not return the matching patients, so the selection did not change. Reload the page.")
  await expectSelected(page, "patients", 1)
  await expect(selectAll).toBeEnabled()
  await expect(bar.getByRole("button", { name: "Undo" })).toHaveCount(0)

  // A press on a row is a change that happened, so the message leaves.
  await rowBox(page, "patients", first).click()
  await expect(bar.getByRole("alert")).toHaveCount(0)
  await rowBox(page, "patients", first).click()
  answer = "noData"
  await selectAll.click()
  await expect(bar.getByRole("alert")).toHaveText("The web server did not return the matching patients, so the selection did not change. Reload the page.")
  await expectSelected(page, "patients", 1)
  await expect(bar.getByRole("button", { name: "Undo" })).toHaveCount(0)

  answer = "late"
  let asked = 0
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/matching-ids/patients") asked += 1
  })
  await selectAll.click()
  await expect(selectAll).toHaveAttribute("aria-busy", "true")
  // A second press during the wait does nothing.
  await selectAll.click()
  expect(asked).toBe(1)
  // Another tab changes the selected patients during the wait.
  await storeSelection(page, "patients", [other])
  await expectSelected(page, "patients", MALE_PATIENTS.length + 1, 1)
  await expect.poll(() => storedSelection(page, "patients")).toEqual([other, ...MALE_PATIENTS])
  await expect(selectAll).not.toHaveAttribute("aria-busy")
  await expect(bar.getByRole("alert")).toHaveCount(0)
  // Undo returns to the selected patients from the time of the answer.
  await bar.getByRole("button", { name: "Undo" }).click()
  await expect.poll(() => storedSelection(page, "patients")).toEqual([other])
})

test("the text about a Select all without the matching rows leaves after the view shows the result of other conditions", async ({ page }) => {
  await page.route((url) => url.pathname === "/matching-ids/patients", async (route) => {
    await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" })
  })
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  await bar.getByRole("button", { name: "Select all" }).click()
  await expect(bar.getByRole("alert")).toHaveText("The web server did not return the matching patients, so the selection did not change. Reload the page.")

  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expectCounts(page, MALE)
  await expect(bar.getByRole("alert")).toHaveCount(0)
})

test("the addresses of the values and of the matching rows answer a request with a problem with the status of the problem", async ({ page }) => {
  const post = (path: string, data: unknown) => page.request.post(path, { data })

  const ids = await post("/matching-ids/samples?v.sex=Male", { selectedPatients: [] })
  expect(ids.status()).toBe(200)
  expect(await ids.json()).toEqual({ status: "ready", ids: sampleIds(MALE) })
  const idsOfUrl = await post("/matching-ids/samples?v.height=1", {})
  expect(idsOfUrl.status()).toBe(400)
  expect(await idsOfUrl.json()).toEqual({ status: "invalidUrl", problems: ["The data have no field \"height\"."] })
  const idsOfBody = await post("/matching-ids/samples", { selectedPatients: "P1" })
  expect(idsOfBody.status()).toBe(400)
  expect(await idsOfBody.text()).toBe("The body of the request is not a request for the ids of the matching rows.")
  const idsOfView = await post("/matching-ids/all", {})
  expect(idsOfView.status()).toBe(404)
  expect(await idsOfView.text()).toBe("The address is not the matching rows of a view.")

  const values = await post("/values?view=samples&field=sex&text=fe", {})
  expect(values.status()).toBe(200)
  expect(await values.json()).toMatchObject({ status: "ready", field: "sex", text: "fe", values: { values: [{ value: "Female" }] } })
  const valuesOfUrl = await post("/values?view=samples&field=height", {})
  expect(valuesOfUrl.status()).toBe(400)
  expect(await valuesOfUrl.json()).toEqual({ status: "invalidUrl", problems: ["The data have no field \"height\" with a list of values."] })
  const valuesOfBody = await post("/values?view=samples&field=sex", { selectedPatients: [1] })
  expect(valuesOfBody.status()).toBe(400)
  expect(await valuesOfBody.text()).toBe("The body of the request is not a request for the values of a field.")
})

test("Clear selection during the wait of Select all ends the wait, and the answer adds no row", async ({ page }) => {
  let answered = 0
  await page.route((url) => url.pathname === "/matching-ids/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    // The view ends the request, so the route can have no request to continue.
    await route.continue().catch(() => undefined)
    answered += 1
  })
  const [first = ""] = ALL
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  const selectAll = bar.getByRole("button", { name: "Select all" })
  await rowBox(page, "patients", first).click()

  await selectAll.click()
  await expect(selectAll).toHaveAttribute("aria-busy", "true")
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "patients", 0)
  await expect(selectAll).not.toHaveAttribute("aria-busy")
  await expect.poll(() => answered).toBe(1)
  // An answer that adds the rows changes the storage a short time after the route continues.
  await page.waitForTimeout(500)
  expect((await storedSelection(page, "patients")).length).toBe(0)
  await expect(bar.getByRole("alert")).toHaveCount(0)

  // Undo returns to the selected patients from before the press on "Clear selection".
  await bar.getByRole("button", { name: "Undo" }).click()
  await expect.poll(() => storedSelection(page, "patients")).toEqual([first])
})

test("Undo during the wait of Select all ends the wait, and the answer adds no row", async ({ page }) => {
  let answered = 0
  await page.route((url) => url.pathname === "/matching-ids/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    // The view ends the request, so the route can have no request to continue.
    await route.continue().catch(() => undefined)
    answered += 1
  })
  const [first = ""] = ALL
  await openScreen(page, "/patients")
  const bar = selectionBar(page, "patients")
  const selectAll = bar.getByRole("button", { name: "Select all" })
  await rowBox(page, "patients", first).click()
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "patients", 0)

  await selectAll.click()
  await expect(selectAll).toHaveAttribute("aria-busy", "true")
  await bar.getByRole("button", { name: "Undo" }).click()
  await expectSelected(page, "patients", 1)
  await expect(selectAll).not.toHaveAttribute("aria-busy")
  await expect.poll(() => answered).toBe(1)
  // An answer that adds the rows changes the storage a short time after the route continues.
  await page.waitForTimeout(500)
  expect(await storedSelection(page, "patients")).toEqual([first])
  await expect(bar.getByRole("alert")).toHaveCount(0)
})

test("the line tells how many selected patients do not match the conditions, and follows a checkbox, Select all, and Clear selection without another request", async ({ page }) => {
  const others = ALL.filter((id) => !MALE_PATIENTS.includes(id)).slice(0, 2)
  const [first = "", second = ""] = MALE_PATIENTS
  // A load command can remove a patient that a person selected before. The patient does not match.
  const stored = [...others, first, "no such patient"]
  await openScreen(page, "/patients")
  await storeSelection(page, "patients", stored)
  const bodies = resultBodies(page, "patients")
  await openScreen(page, "/patients?v.sex=Male")
  await expectSelected(page, "patients", 4, 3)
  expect(bodies).toEqual([{ columns: null, selectedPatients: [], selectedRows: stored }])

  await rowBox(page, "patients", second).click()
  await expectSelected(page, "patients", 5, 3)
  await rowBox(page, "patients", first).click()
  await expectSelected(page, "patients", 4, 3)
  await pageBox(page).click()
  await expectSelected(page, "patients", 33, 3)
  const bar = selectionBar(page, "patients")
  await bar.getByRole("button", { name: "Select all" }).click()
  await expectSelected(page, "patients", MALE_PATIENTS.length + 3, 3)
  // The view knows the number after each of these changes, so the view does not ask again. A request comes a short time after a change.
  await page.waitForTimeout(500)
  expect(bodies).toHaveLength(1)

  // After "Undo", only the web server knows the number.
  await bar.getByRole("button", { name: "Undo" }).click()
  await expectSelected(page, "patients", 33, 3)
  await expect.poll(() => bodies.length).toBe(2)
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "patients", 0)
  await rowBox(page, "patients", second).click()
  await expectSelected(page, "patients", 1)
  await bar.getByRole("button", { name: "Clear selection" }).click()
  await page.waitForTimeout(500)
  expect(bodies).toHaveLength(2)
})

test("Undo of Clear selection returns to the number of selected patients that do not match, also for the second time with the same selected patients", async ({ page }) => {
  const others = ALL.filter((id) => !MALE_PATIENTS.includes(id)).slice(0, 2)
  await openScreen(page, "/patients")
  await storeSelection(page, "patients", [...others, MALE_PATIENTS[0] ?? ""])
  await openScreen(page, "/patients?v.sex=Male")
  await expectSelected(page, "patients", 3, 2)
  for (const time of [1, 2]) {
    await selectionBar(page, "patients").getByRole("button", { name: "Clear selection" }).click()
    await expectSelected(page, "patients", 0)
    await selectionBar(page, "patients").getByRole("button", { name: "Undo" }).click()
    await expect(selectionBar(page, "patients").getByRole("status"), `time ${String(time)}`).toContainText("3 patients selected")
    await expectSelected(page, "patients", 3, 2)
  }
})

test("the number of selected rows that do not match changes with the conditions, and with a change of the selected rows in another tab", async ({ page }) => {
  const samples = sampleIds(conditions())
  const male = new Set(sampleIds(MALE))
  const selected = samples.slice(0, 40)
  const notMale = selected.filter((id) => !male.has(id)).length
  expect(notMale).toBeGreaterThan(0)
  expect(notMale).toBeLessThan(40)

  await openScreen(page, "/samples")
  await storeSelection(page, "samples", selected)
  await openScreen(page, "/samples")
  await expectSelected(page, "samples", 40)
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expectSelected(page, "samples", 40, notMale)

  // Another tab without the condition adds samples, of which some samples do not match in this tab.
  const other = await page.context().newPage()
  await openScreen(other, "/samples?s.page=2")
  await pageBox(other).click()
  const both = samples.slice(0, 60)
  await expectSelected(other, "samples", 60)
  await expectSelected(page, "samples", 60, both.filter((id) => !male.has(id)).length)
  // The other tab removes every selected row. The number of no row is known, so the view does not ask.
  const bodies = resultBodies(page, "samples")
  await selectionBar(other, "samples").getByRole("button", { name: "Clear selection" }).click()
  await expectSelected(page, "samples", 0)
  await page.waitForTimeout(500)
  expect(bodies).toEqual([])
  await other.close()
})

test("the number of selected rows that do not match is right after two changes in another tab, of which the second comes during the request for the first", async ({ page }) => {
  const others = ALL.filter((id) => !MALE_PATIENTS.includes(id))
  await openScreen(page, "/patients?v.sex=Male")
  const other = await page.context().newPage()
  await openScreen(other, "/samples")
  let requests = 0
  await page.route((url) => url.pathname === "/result/patients", async (route) => {
    requests += 1
    await new Promise((resolve) => setTimeout(resolve, 800))
    // The view can end the request before the route continues.
    await route.continue().catch(() => undefined)
  })
  await storeSelection(other, "patients", others.slice(0, 1))
  await expect.poll(() => requests).toBe(1)
  await storeSelection(other, "patients", others.slice(0, 3))
  await expectSelected(page, "patients", 3, 3)
  await other.close()
})

test("the number of selected rows that do not match is right after the conditions change during the wait of Select all, and after a press during the wait of the result", async ({ page }) => {
  let late = true
  await page.route((url) => url.pathname === "/matching-ids/patients", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await page.route((url) => url.pathname === "/result/patients" && url.search.includes("Female"), async (route) => {
    if (late) await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  const female = new Set(patientIds(conditions({ values: [{ field: "sex", values: ["Female"], noValue: false }] })))
  const notFemale = (ids: readonly string[]): number => ids.filter((id) => !female.has(id)).length

  // The answer of "Select all" has the male patients, and arrives after the result for the female patients.
  late = false
  await openScreen(page, "/patients?v.sex=Male")
  await selectionBar(page, "patients").getByRole("button", { name: "Select all" }).click()
  await condition(page, "Sex").getByRole("checkbox", { name: "Female", exact: true }).click()
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await expect(page).toHaveURL(/\/patients\?v\.sex=Female$/)
  expect(notFemale(MALE_PATIENTS)).toBeGreaterThan(0)
  await expectSelected(page, "patients", MALE_PATIENTS.length, notFemale(MALE_PATIENTS))
  await selectionBar(page, "patients").getByRole("button", { name: "Clear selection" }).click()

  // A person presses the row of a male patient while the view waits for the result for the female patients.
  late = true
  await openScreen(page, "/patients?v.sex=Male")
  const [first = ""] = MALE_PATIENTS.filter((id) => !female.has(id))
  await condition(page, "Sex").getByRole("checkbox", { name: "Female", exact: true }).click()
  await condition(page, "Sex").getByRole("checkbox", { name: "Male", exact: true }).click()
  await rowBox(page, "patients", first).click()
  await expectSelected(page, "patients", 1, 1)
  await expect(page).toHaveURL(/\/patients\?v\.sex=Female$/)
})

for (const width of [1180, 1280, 1366, 1440, 1500]) {
  test(`the table does not move after a person selects the first row and more rows in a window with the width ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const view of ["patients", "samples"] as const) {
      await openScreen(page, `/${view}`)
      const row = page.locator("tbody").getByRole("checkbox").first()
      const y = async (): Promise<number> => (await row.boundingBox())?.y ?? Number.NaN
      const before = await y()
      await row.click()
      await expectSelected(page, view, 1)
      expect(await y()).toBe(before)
      await pageBox(page).click()
      await expectSelected(page, view, 30)
      expect(await y()).toBe(before)
      // The controls that only keep their place are not in sight.
      await selectionBar(page, view).getByRole("button", { name: "Clear selection" }).click()
      await expect(selectionBar(page, view).getByText("Clear selection")).toBeHidden()
      await expect(selectionBar(page, view).getByText("Export TSV")).toBeHidden()
    }
  })
}
