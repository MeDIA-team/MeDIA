import type { Config } from "./config"

/** A config file that follows every rule: a field of each type, a group of two data types, and a data type outside a group. */
export function exampleConfig(): Config {
  return {
    filter: {
      fields: [
        { id: "patientId", label: "Patient ID", type: "string" },
        { id: "sampleId", label: "Sample ID", type: "string" },
        { id: "dataType", label: "Data type", type: "string" },
        { id: "sex", label: "Sex", type: "string" },
        { id: "age", label: "Age", type: "integer" },
        { id: "samplingDate", label: "Sampling date", type: "date" },
      ],
    },
    selector: {
      dataAvailabilityLabel: "Data availability",
      dataType: [
        {
          id: "microbiome",
          label: "Microbiome",
          child: [
            { id: "16sSequencing", label: "16S Sequencing" },
            { id: "metagenomeSequencing", label: "Metagenome Sequencing" },
          ],
        },
        { id: "bloodTest", label: "Blood test" },
      ],
    },
  }
}
