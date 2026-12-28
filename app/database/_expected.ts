import type { Config } from "../data-files/config"

import type { DatabaseContent } from "./_database"

const KEYS = ["patientId", "sampleId", "dataType"]

/** The order of DuckDB for text: by the code points, which is the order of the bytes of UTF-8. */
export function byCodePoints(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b))
}

function byColumns(a: readonly string[], b: readonly string[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const order = byCodePoints(a[index] ?? "", b[index] ?? "")
    if (order !== 0) return order
  }
  return 0
}

/**
 * The rows that the load command must write for the data entries, in the form that
 * `readDatabase` returns. The function does not use the code of the load command.
 */
export function expectedContent(config: Config, entries: readonly Record<string, unknown>[], format: number): DatabaseContent {
  const fields = config.filter.fields.filter((field) => !KEYS.includes(field.id))
  const fieldIds = new Set(config.filter.fields.map((field) => field.id))
  const own = (entry: Record<string, unknown>, key: string): unknown => (Object.hasOwn(entry, key) ? entry[key] : undefined)

  /** The different values of each field in the entries, in ascending order, and the different data types. */
  function lists(group: readonly Record<string, unknown>[]): Record<string, string[]> {
    const columns: Record<string, string[]> = {}
    fields.forEach((field, index) => {
      const values = [...new Set(group.map((entry) => own(entry, field.id)).filter((value) => value !== undefined && value !== null))]
      columns[`f${index}`] = field.type === "integer"
        ? (values as number[]).sort((a, b) => a - b).map((value) => String(value))
        : (values as string[]).sort(byCodePoints)
    })
    columns.data_types = [...new Set(group.map((entry) => String(entry.dataType)))].sort(byCodePoints)
    return columns
  }
  const groupBy = (key: string) => Map.groupBy(entries, (entry) => String(entry[key]))

  const sample = [...groupBy("sampleId")]
    .map(([sampleId, group]) => ({ sample_id: sampleId, patient_id: String(group[0]?.patientId), ...lists(group) }))
    .sort((a, b) => byColumns([a.patient_id, a.sample_id], [b.patient_id, b.sample_id]))
  const patient = [...groupBy("patientId")]
    .map(([patientId, group]) => {
      const sampleIds = [...new Set(group.map((entry) => String(entry.sampleId)))].sort(byCodePoints)
      return { patient_id: patientId, sample_ids: sampleIds, ...lists(group), samples: String(sampleIds.length) }
    })
    .sort((a, b) => byCodePoints(a.patient_id, b.patient_id))

  const metaRows = new Map<string, string[]>()
  for (const entry of entries) {
    for (const [key, value] of Object.entries(entry)) {
      if (fieldIds.has(key) || KEYS.includes(key) || value === null) continue
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") throw new Error("The entry is not valid.")
      const row = [String(entry.dataType), key, String(entry.patientId), String(entry.sampleId), String(value)]
      metaRows.set(JSON.stringify(row), row)
    }
  }
  const meta = [...metaRows.values()].sort(byColumns)
  const metaField = [...new Map(meta.map(([dataType = "", key = ""]) => [JSON.stringify([dataType, key]), [dataType, key]])).values()].sort(byColumns)

  return {
    tables: ["load", "meta", "meta_field", "patient", "sample"],
    load: [{ format, config: JSON.stringify(config) }],
    sample,
    patient,
    meta: meta.map(([dataType, key, patientId, sampleId, value]) => ({ patient_id: patientId, sample_id: sampleId, data_type: dataType, key, value })),
    metaField: metaField.map(([dataType, key]) => ({ data_type: dataType, key })),
  }
}
