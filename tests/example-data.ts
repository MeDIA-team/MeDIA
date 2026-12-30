// Writes a config file and an entry file of synthetic data, for development and for the
// end-to-end tests. The same number of patients and the same seed give the same two files.
//
// Usage: npx tsx tests/example-data.ts <output directory> [<number of patients> [<seed>]]

import { once } from "node:events"
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { Config } from "../app/data-files/config"

export type ExampleEntry = Record<string, string | number | boolean | null>

const RESEARCHES = [
  "Retrospective clinical data",
  "Microbiome",
  "Bleach bath",
  "Maemuki",
  "Biomarker",
  "Microbiome with intervention",
  "Genome",
  "Mobile app",
  "Tight junction",
]
const DISEASES = [
  "Basal_cell_carcinoma",
  "Chronic_granulomatous_disease",
  "Dermatomyositis",
  "Hypereosinophilic_syndrome",
  "IdA_pemphigus",
  "acne",
  "chronic_eczema",
  "insect_bite",
  "pemphigus_foliaceus",
  "pemphigus_vulgaris",
  "prurigo",
  "prurigo_nodularis",
  "psoriasis_vulgaris",
  "seborrheic_dermatitis",
]

/**
 * The first year and the last year of the sampling dates. A test of a period that ends
 * today sets the clock of the browser to a day soon after the last year, so that each
 * period has samples.
 */
export const SAMPLING_YEARS = [2017, 2026] as const

/** The age of a patient in the first year of the sampling dates: the youngest age and the oldest age. */
const FIRST_AGES = [11, 90] as const

/** The data types, from the most common data type to the rarest data type. */
const DATA_TYPES = ["clinicalLabData", "microbiome", "skinImage", "RNAseq", "medicationData", "cytokine", "cutometer", "genome", "histology", "nerveImaging"]

/** The config file of the synthetic data: a field of each type, labels with Japanese text, and a group of data types in a group. */
export const EXAMPLE_CONFIG: Config = {
  filter: {
    fields: [
      { id: "research", label: "Research", type: "string" },
      { id: "patientId", label: "AID", type: "string" },
      { id: "researchId", label: "Research ID", type: "string" },
      { id: "sex", label: "Sex", type: "string" },
      { id: "age", label: "Age", type: "integer" },
      { id: "diseaseCategory", label: "Disease category", type: "string" },
      { id: "disease", label: "Disease", type: "string" },
      { id: "sampleId", label: "Sample ID", type: "string" },
      { id: "samplingDate", label: "Sampling date", type: "date" },
      { id: "dataType", label: "Data type", type: "string" },
    ],
  },
  selector: {
    dataAvailabilityLabel: "Data availability",
    dataType: [
      {
        id: "categoryA",
        label: "Category A",
        child: [
          { id: "skinImage", label: "Skin image" },
          { id: "microbiome", label: "Microbiome" },
          { id: "cutometer", label: "Cutometer" },
        ],
      },
      {
        id: "categoryB",
        label: "Category B",
        child: [
          { id: "RNAseq", label: "RNA-seq" },
          { id: "medicationData", label: "処方 (Medication data)" },
        ],
      },
      {
        id: "categoryC",
        label: "Category C",
        child: [
          { id: "genome", label: "Genome" },
          { id: "histology", label: "Histology" },
          {
            id: "childCategoryD",
            label: "Child category D",
            child: [
              { id: "clinicalLabData", label: "血液検査データ" },
              { id: "cytokine", label: "Cytokine" },
              { id: "nerveImaging", label: "Nerve imaging" },
            ],
          },
        ],
      },
    ],
  },
}

/**
 * The data entries of the given number of patients, in the format of the entry file.
 *
 * The data entries have the cases that the app handles:
 *
 * - An unknown value is `null` in one half of the cases, and the key is absent in the other half.
 * - A sample has one data entry or more, and a patient has samples of one research or more.
 * - One data entry in 200 has another `disease` than the other data entries of the sample.
 * - A meta field has a name with Japanese text, a space, `/`, or `(`. A value is a text, a
 *   number, or a boolean, and some texts have a tab character and a newline character.
 */
export function* exampleEntries(patients: number, seed: number): Generator<ExampleEntry> {
  // mulberry32
  let state = seed >>> 0
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number): number => Math.floor(random() * (max - min + 1)) + min
  /** The value at a place from 0 to 1 in the list. Without a place, each value is as likely as the others. */
  const pick = <T>(values: readonly T[], place = random()): T => values[Math.floor(place * values.length)] as T
  const pad = (value: number, length: number): string => String(value).padStart(length, "0")
  // The first data types are common, and the last data types are rare.
  const pickDataType = (): string => pick(DATA_TYPES, random() ** 2)

  for (let patient = 0; patient < patients; patient += 1) {
    const patientId = Array.from({ length: 64 }, () => "0123456789abcdef"[int(0, 15)]).join("")
    const sex = random() < 0.1 ? null : pick(["Male", "Female"])
    const birthYear = int(SAMPLING_YEARS[0] - FIRST_AGES[1], SAMPLING_YEARS[0] - FIRST_AGES[0])
    const kind = random()
    const disease = kind < 0.4 ? "AD" : kind < 0.5 ? null : kind < 0.7 ? "Normal" : pick(DISEASES)
    const diseaseCategory = disease === null ? null : disease === "AD" || disease === "Normal" ? disease : "Other"

    const researches = new Set<string>()
    const researchCount = int(1, 3)
    while (researches.size < researchCount) researches.add(pick(RESEARCHES))

    for (const research of researches) {
      const researchId = `R${pad(patient, 6)}${pad(RESEARCHES.indexOf(research), 2)}`
      const sampleIds = new Set<string>()
      const sampleCount = int(1, 5)
      for (let sample = 0; sample < sampleCount; sample += 1) {
        const [year, month, day] = [int(SAMPLING_YEARS[0], SAMPLING_YEARS[1]), int(1, 12), int(1, 28)]
        const dateKnown = random() >= 0.05
        const samplingDate = dateKnown ? `${year}-${pad(month, 2)}-${pad(day, 2)}` : null
        const base = `${researchId}-${dateKnown ? `${year}${pad(month, 2)}${pad(day, 2)}` : "unknown"}`
        let sampleId = base
        for (let serial = 2; sampleIds.has(sampleId); serial += 1) sampleId = `${base}_${serial}`
        sampleIds.add(sampleId)
        const age = dateKnown && random() >= 0.03 ? year - birthYear : null

        const dataTypes = new Set<string>()
        const dataTypeCount = int(1, 5)
        while (dataTypes.size < dataTypeCount) dataTypes.add(pickDataType())
        for (const dataType of dataTypes) {
          const entry: ExampleEntry = { research, patientId, researchId, sampleId, dataType }
          if (sex !== null || random() < 0.5) entry.sex = sex
          if (age !== null || random() < 0.5) entry.age = age
          if (diseaseCategory !== null || random() < 0.5) entry.diseaseCategory = diseaseCategory
          if (disease !== null || random() < 0.5) entry.disease = random() < 0.005 ? pick(DISEASES) : disease
          if (samplingDate !== null || random() < 0.5) entry.samplingDate = samplingDate

          if (random() >= 0.2) entry["File Path"] = `/data/${dataType}/${sampleId}.txt`
          if (dataType === "RNAseq") {
            entry["Library Prep"] = pick(["Lab A", "Lab B"])
          } else if (dataType === "skinImage") {
            entry["Body Region"] = pick(["Back", "Thigh", "Arm", "Others"])
            entry["撮影 部位/左右"] = pick(["左", "右"])
          } else if (dataType === "clinicalLabData") {
            entry["IgE (IU/mL)"] = int(0, 5000)
            entry["備考"] = random() < 0.3 ? "再検査\tあり\n要確認" : "なし"
          } else if (dataType === "microbiome") {
            entry.Paired = random() < 0.5
          } else if (dataType === "cytokine") {
            entry["スコア (合計)"] = int(0, 72)
          }
          yield entry
        }
      }
    }
  }
}

if (import.meta.main) {
  const [directory, patients = "1000", seed = "1", ...rest] = process.argv.slice(2)
  if (directory === undefined || rest.length > 0 || !/^[1-9][0-9]*$/.test(patients) || !/^[0-9]+$/.test(seed)) {
    console.error("Usage: npx tsx tests/example-data.ts <output directory> [<number of patients> [<seed>]]")
    process.exitCode = 1
  } else {
    const configPath = join(directory, "config.json")
    const entryPath = join(directory, "data.jsonl")
    mkdirSync(directory, { recursive: true })
    writeFileSync(configPath, JSON.stringify(EXAMPLE_CONFIG, null, 2) + "\n")

    const out = createWriteStream(entryPath)
    let entries = 0
    for (const entry of exampleEntries(Number(patients), Number(seed))) {
      entries += 1
      // If the disk is slow, then the script waits, so that the script does not keep the lines in memory.
      if (!out.write(JSON.stringify(entry) + "\n")) await once(out, "drain")
    }
    out.end()
    await once(out, "finish")
    console.log(`Wrote ${configPath} and ${entryPath}: ${entries} data entries of ${patients} patients.`)
  }
}
