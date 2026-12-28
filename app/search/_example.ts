import type { Conditions } from "./conditions"

/**
 * Data entries for `exampleConfig()`. The comments have the values of each sample.
 *
 * | Patient | Sample | Data types                | sex    | age    | samplingDate |
 * |---------|--------|---------------------------|--------|--------|--------------|
 * | P1      | S1     | bloodTest                 | female | 30     | 2019-06-01   |
 * | P1      | S2     | 16sSequencing             | female | 31     | 2020-03-01   |
 * | P2      | S3     | bloodTest, 16sSequencing  | male   | 40     | 2021-01-15   |
 * | P2      | S4     | metagenomeSequencing      | male   | 41     | 2021-02-01   |
 * | P3      | S5     | bloodTest                 |        |        |              |
 * | P4      | S6     | 16sSequencing             | female | 30, 35 | 2020-01-01   |
 * | P4      | S7     | bloodTest                 | female | 9      | 2018-05-05   |
 */
export const ENTRIES: Record<string, unknown>[] = [
  { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "female", age: 30, samplingDate: "2019-06-01", IgE: 9 },
  { patientId: "P1", sampleId: "S2", dataType: "16sSequencing", sex: "female", age: 31, samplingDate: "2020-03-01", filepath: "/data/S2.fastq" },
  { patientId: "P2", sampleId: "S3", dataType: "bloodTest", sex: "male", age: 40, samplingDate: "2021-01-15", IgE: 10 },
  { patientId: "P2", sampleId: "S3", dataType: "16sSequencing", sex: "male", age: 40, samplingDate: "2021-01-15", filepath: "/data/S3_2.fastq" },
  { patientId: "P2", sampleId: "S3", dataType: "16sSequencing", sex: "male", age: 40, samplingDate: "2021-01-15", filepath: "/data/S3_1.fastq" },
  { patientId: "P2", sampleId: "S4", dataType: "metagenomeSequencing", sex: "male", age: 41, samplingDate: "2021-02-01" },
  { patientId: "P3", sampleId: "S5", dataType: "bloodTest", sex: null },
  { patientId: "P4", sampleId: "S6", dataType: "16sSequencing", sex: "female", age: 35, samplingDate: "2020-01-01", filepath: "/data/S6.fastq" },
  { patientId: "P4", sampleId: "S6", dataType: "16sSequencing", sex: "female", age: 30, samplingDate: "2020-01-01", filepath: "/data/S6.fastq" },
  { patientId: "P4", sampleId: "S7", dataType: "bloodTest", sex: "female", age: 9, samplingDate: "2018-05-05", IgE: 9 },
]

/** Conditions that every sample matches, changed in the given parts. */
export function conditions(changed: Partial<Conditions> = {}): Conditions {
  return { values: [], ranges: [], dataTypes: { ids: [], mode: "sample" }, selectedPatients: null, ...changed }
}
