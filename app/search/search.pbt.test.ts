import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { world } from "./_arbitraries"
import { withDatabase } from "./_database"
import { expectedCounts, expectedDataTypeCounts, expectedFieldValues, expectedFieldsWithoutValue, expectedMatchingIds, expectedPatientRows, expectedSampleRows, expectedTsv, modelSamples } from "./_model"
import { joined } from "./_text"
import { counts, dataTypeCounts, fieldValues, fieldsWithoutValue } from "./counts.server"
import { matchingIds, patientRows, sampleRows } from "./rows.server"
import { tsv } from "./tsv.server"

describe("the search", () => {
  it("returns, for every data set and every request, the result that the rules of the search give for the data entries", async () => {
    await fc.assert(fc.property(world(), async ({ config, entries, searches }) => {
      const samples = modelSamples(config, entries)
      await withDatabase(config, entries, async (database) => {
        expect(await fieldsWithoutValue(database), "fields with a sample without a value").toEqual(expectedFieldsWithoutValue(config, samples))
        for (const [index, { conditions, fieldId, valueSearch, columns, sampleSort, patientSort, limit, offset, selectedRows }] of searches.entries()) {
          // The report of a failure has all requests of the data set, so the message tells which request and which function failed.
          const of = (result: string): string => `request ${index}: ${result}`
          for (const view of ["patients", "samples"] as const) {
            expect(await counts(database, view, conditions), of(`counts of the ${view} view`)).toEqual(expectedCounts(samples, view, conditions))
            expect(await fieldValues(database, view, conditions, fieldId, valueSearch), of(`values of the field in the ${view} view`)).toEqual(expectedFieldValues(samples, view, conditions, fieldId, valueSearch))
            expect(await dataTypeCounts(database, view, conditions), of(`counts of the data types in the ${view} view`)).toEqual(expectedDataTypeCounts(config, samples, view, conditions))
            expect(await matchingIds(database, view, conditions), of(`ids of the ${view} view`)).toEqual(expectedMatchingIds(samples, view, conditions))
            const sort = view === "patients" ? patientSort : sampleSort
            for (const selected of [null, selectedRows[view]]) {
              expect(await joined(tsv(database, { view, conditions, selected, columns, sort })), of(`TSV of the ${selected === null ? "matching" : "selected"} rows of the ${view} view`))
                .toBe(expectedTsv(config, samples, view, conditions, selected, columns, sort))
            }
          }
          const samplePage = { columns, sort: sampleSort, limit, offset }
          expect(await sampleRows(database, conditions, samplePage), of("rows of the samples view")).toEqual(expectedSampleRows(config, samples, conditions, samplePage))
          const patientPage = { columns, sort: patientSort, limit, offset }
          expect(await patientRows(database, conditions, patientPage), of("rows of the patients view")).toEqual(expectedPatientRows(config, samples, conditions, patientPage))
        }
      })
      // Each step of a shrink loads a database file, and a shrink takes minutes. Therefore,
      // the run ends at the first failure. To shrink a failure, run the property again with
      // the `seed` and the `path` of the report, and with `endOnFailure: false`.
    }), { numRuns: 100, endOnFailure: true })
  }, 120_000)
})
