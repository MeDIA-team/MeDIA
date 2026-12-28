import type { Page } from "@playwright/test"

import { modelSamples, type ModelSample } from "../../app/search/_model"
import { EXAMPLE_CONFIG, exampleEntries } from "../example-data"

/**
 * The data that the instance must have: the synthetic data of `tests/example-data.ts`
 * with the default number of patients and the default seed. The tests count each
 * expected value from these data entries, and not with the code of the app.
 */
export const CONFIG = EXAMPLE_CONFIG
export const SAMPLES: ModelSample[] = modelSamples(CONFIG, [...exampleEntries(1000, 1)])
export const ALL_SAMPLES = SAMPLES.length
export const ALL_PATIENTS = new Set(SAMPLES.map((sample) => sample.patientId)).size

/** A number in the form of the views, for example `5,881`. */
export function count(value: number): string {
  return value.toLocaleString("en-US")
}

/**
 * Fails with the reason if the instance does not have the synthetic data. Without this
 * check, every test would fail with a count that differs, and the reason would not be clear.
 */
export async function expectExampleData(page: Page): Promise<void> {
  const response = await page.request.get("/patients")
  const html = await response.text()
  const all = [` / ${count(ALL_PATIENTS)} patients<`, ` / ${count(ALL_SAMPLES)} samples<`]
  if (response.status() !== 200 || !all.every((text) => html.includes(text))) {
    throw new Error("The instance does not have the synthetic data of tests/example-data.ts. Create and load the data before the end-to-end tests (docs/development.md).")
  }
}
