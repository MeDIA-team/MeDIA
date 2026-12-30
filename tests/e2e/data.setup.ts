import { expect, test } from "@playwright/test"

import { conditions } from "../../app/search/_example"
import { expectedTsv } from "../../app/search/_model"

import { ALL_COLUMNS, CONFIG, SAMPLES, expectSameLines, tokenOf } from "./_data"
import { expectAccepted } from "./_instance"

const LOAD = "Create and load the synthetic data of tests/example-data.ts before the end-to-end tests (docs/development.md)."

/**
 * The check of the data of the instance. Every other test runs only after this check.
 *
 * The tests count each expected value from the data entries of `tests/example-data.ts`.
 * With other data, each test would fail with a value that differs, and the reason would
 * not be clear. The export of all samples with every column has every value of every
 * data entry, so the check compares this export. Two numbers, such as the number of
 * patients and the number of samples, are the same for data entries with other values.
 */
test("the instance has the synthetic data: the export of all samples with every column has every value of the data entries", async ({ request }) => {
  const response = await request.post("/tsv/samples", {
    form: { body: JSON.stringify({ columns: ALL_COLUMNS.map(tokenOf), selectedPatients: [], rows: null, time: "2026-12-30T093005" }) },
  })
  expectAccepted(response.status())
  // A decoder removes a byte order mark by default, and the expected text starts with the byte order mark.
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await response.body())
  expect(response.status(), `The instance did not answer with the export of all samples: ${text.trim()} ${LOAD}`).toBe(200)
  expectSameLines(
    text,
    expectedTsv(CONFIG, SAMPLES, "samples", conditions(), null, ALL_COLUMNS, null),
    `The export of all samples differs from the data entries of tests/example-data.ts. If the instance has other data, then do this: ${LOAD}`,
  )
})
