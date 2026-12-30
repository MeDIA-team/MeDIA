# Data files

A data parser writes two files for MeDIA: a config file and an entry file. This document defines the formats of the two files. [commands.md](commands.md) describes the commands that validate and load the two files. [overview.md](overview.md) defines the terms.

## Config file

The config file is a JSON file. The config file defines the fields and the data types of a site.

```json
{
  "filter": {
    "fields": [
      { "id": "patientId", "label": "Patient ID", "type": "string" },
      { "id": "sampleId", "label": "Sample ID", "type": "string" },
      { "id": "sex", "label": "Sex", "type": "string" },
      { "id": "age", "label": "Age", "type": "integer" },
      { "id": "samplingDate", "label": "Sampling date", "type": "date" },
      { "id": "dataType", "label": "Data type", "type": "string" }
    ]
  },
  "selector": {
    "dataAvailabilityLabel": "Data availability",
    "dataType": [
      {
        "id": "microbiome",
        "label": "Microbiome",
        "child": [
          { "id": "16sSequencing", "label": "16S Sequencing" },
          { "id": "metagenomeSequencing", "label": "Metagenome Sequencing" }
        ]
      },
      { "id": "bloodTest", "label": "Blood test" }
    ]
  }
}
```

| Item | Content |
|---|---|
| `filter.fields[]` | The fields. Each field has `id`, `label`, and `type`. The views show the conditions and the columns in the order of the fields. Only the condition on data types has a fixed place: the condition on data types is before the conditions of the other fields. |
| `filter.fields[].id` | The key of the field in a data entry |
| `filter.fields[].label` | The name of the field in the views |
| `filter.fields[].type` | `string`, `integer`, or `date`. The type decides the kind of condition that the field has ([search.md](search.md)). |
| `selector.dataType[]` | The tree of the data types. Each item has `id` and `label`. An item with `child` is a group of data types. An item without `child` is a data type. |
| `selector.dataAvailabilityLabel` | The name, in the views, of the columns that show the data availability of the data types |

The JSON Schema of the config file is `app/config.schema.json`. The config file also follows these rules:

- `filter.fields` has the three fields `patientId`, `sampleId`, and `dataType`, and the type of the three fields is `string`. The app creates the samples and the patients from `sampleId` and `patientId`, and the app applies the condition on data types to `dataType`.
- An `id` is unique in `filter.fields`, and an `id` is unique in the tree of the data types. In addition, the `id` of a data type differs from the `id` of every field. The TSV export uses the `id` values as the names of the columns, so two equal `id` values would give two columns the same name.
- The config file does not define the meta fields. The app reads the meta fields from the entry file.

## Entry file

The entry file is a JSON Lines file in UTF-8. Each line is one JSON object, and each JSON object is one data entry. A data entry tells that a piece of data of one data type exists for one sample.

```json
{"patientId": "P001", "sampleId": "R101-20200401", "dataType": "16sSequencing", "sex": "female", "age": 34, "samplingDate": "2020-04-01", "filepath": "/data/16s/R101-20200401.fastq.gz"}
{"patientId": "P001", "sampleId": "R101-20200401", "dataType": "bloodTest", "sex": "female", "age": 34, "samplingDate": "2020-04-01", "IgE": "1200"}
{"patientId": "P002", "sampleId": "R205-20210115", "dataType": "bloodTest", "sex": null, "samplingDate": "2021-01-15"}
```

| Key | Value |
|---|---|
| `patientId`, `sampleId` | A string that is not empty. The two keys are required. |
| `dataType` | The `id` of a data type of the config file. The key is required. The `id` of a group of data types is not a valid value. |
| The `id` of another field | A value of the type of the field: a string for `string`, an integer from -9007199254740991 to 9007199254740991 for `integer`, and a string in the form `YYYY-MM-DD`, from `0001-01-01` to `9999-12-31`, for `date` |
| Any other key | A meta field of the data type of the data entry. The value is a string, a boolean, or a number from -9007199254740991 to 9007199254740991. |

The entry file follows these rules:

- The entry file has no empty line, and the entry file does not start with a byte order mark (BOM).
- Every key and every string is valid Unicode text, also in the config file. For example, the escape sequence `\ud800` without the other half of the surrogate pair is an error.
- The app reads a number as a double-precision number and shows the shortest form, for example `1` for `1.0`. If a value has many digits, or if the form of the digits is important, then write the value as a string.
- If a value is unknown, then write `null` or omit the key. Do not write a placeholder such as `999` or `NA`. The app handles a placeholder as a real value, so the placeholder appears in the lists of values, and the placeholder matches a range.
- The data entries that have the same `sampleId` are one sample. These data entries must have the same `patientId`, because a sample belongs to one patient.
- Write the same values of the fields in every data entry of one sample. If the values of a field differ, then the sample has all of the values.
- A sample can have more than one data entry of the same data type, for example one data entry for each file.
