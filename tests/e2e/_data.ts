import type { Page } from "@playwright/test"

import { expectedColumns, leaves } from "../../app/search/_columns"
import { modelSamples, type ModelSample } from "../../app/search/_model"
import type { MetaFields } from "../../app/search/columns"
import type { Column } from "../../app/search/conditions"
import { EXAMPLE_CONFIG, exampleEntries } from "../example-data"

import { expectAccepted } from "./_instance"

/**
 * The data that the instance must have: the synthetic data of `tests/example-data.ts`
 * with the default number of patients and the default seed. The tests count each
 * expected value from these data entries, and not with the code of the app.
 */
export const CONFIG = EXAMPLE_CONFIG
export const SAMPLES: ModelSample[] = modelSamples(CONFIG, [...exampleEntries(1000, 1)])
export const ALL_SAMPLES = SAMPLES.length
export const ALL_PATIENTS = new Set(SAMPLES.map((sample) => sample.patientId)).size

/**
 * The meta fields of each data type, counted from the data entries: the names of the
 * values of a data entry that are not a field, in the order of the Unicode code points.
 */
export const META_FIELDS: MetaFields = leaves(CONFIG).map((dataType) => {
  const keys = new Set<string>()
  for (const sample of SAMPLES) {
    for (const name of sample.meta.keys()) {
      const [of, key] = JSON.parse(name) as [string, string]
      if (of === dataType) keys.add(key)
    }
  }
  // The order of the bytes of UTF-8 is the order of the code points.
  return { dataType, keys: [...keys].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))) }
}).filter((item) => item.keys.length > 0)

/** Every column that the data have, in the order of the columns of a table. */
export const ALL_COLUMNS: Column[] = expectedColumns(CONFIG, META_FIELDS)

/** A number in the form of the views, for example `5,881`. */
export function count(value: number): string {
  return value.toLocaleString("en-US")
}

/**
 * Fails with the reason if the instance does not have the synthetic data. Without this
 * check, every test would fail with a count that differs, and the reason would not be clear.
 */
export async function expectExampleData(page: Page): Promise<void> {
  const response = await page.request.post("/result/patients", { data: { columns: null } })
  expectAccepted(response.status())
  const counts = response.status() === 200 ? (await response.json() as { result: { counts: { allPatients: number, allSamples: number } } }).result.counts : null
  if (counts?.allPatients !== ALL_PATIENTS || counts.allSamples !== ALL_SAMPLES) {
    throw new Error("The instance does not have the synthetic data of tests/example-data.ts. Create and load the data before the end-to-end tests (docs/development.md).")
  }
}
