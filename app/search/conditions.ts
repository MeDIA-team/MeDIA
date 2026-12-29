/** The view of a request. The Patients view counts and lists patients, and the Samples view counts and lists samples. */
export type View = "patients" | "samples"

export const VIEWS: readonly View[] = ["patients", "samples"]

/**
 * The condition of a `string` field, without the field `dataType`.
 *
 * A sample matches if the sample has one of the values, or if `noValue` is true and the
 * sample has no value of the field. A condition without a value and without `noValue` is
 * not a condition.
 */
export interface ValueCondition {
  /** The `id` of the field. */
  field: string
  values: readonly string[]
  noValue: boolean
}

/**
 * The condition of an `integer` field or a `date` field.
 *
 * A sample matches if the sample has a value from `min` to `max`. The range includes the
 * two limits. A limit that is `null` is an empty limit. A condition with two empty limits
 * is not a condition.
 */
export interface RangeCondition {
  /** The `id` of the field. */
  field: string
  /** An integer for an `integer` field, and a text in the form `YYYY-MM-DD` for a `date` field. */
  min: number | string | null
  max: number | string | null
}

/**
 * How the condition on data types combines the selected data types.
 *
 * - `sample`: All in one sample.
 * - `patient`: All in one patient.
 * - `any`: Any.
 */
export type DataTypeMode = "sample" | "patient" | "any"

/** The condition on data types. A condition without a data type is not a condition. */
export interface DataTypeCondition {
  /** The `id` values of the selected data types. An `id` that the config file does not have is a data type that no sample has. */
  ids: readonly string[]
  mode: DataTypeMode
}

/** The conditions of a request. */
export interface Conditions {
  values: readonly ValueCondition[]
  ranges: readonly RangeCondition[]
  dataTypes: DataTypeCondition
  /**
   * The ids of the selected patients if the condition on the selected patients is active,
   * and `null` if the condition is not active. Only the Samples view has this condition.
   */
  selectedPatients: readonly string[] | null
}

/** A column of a view. */
export type Column =
  | { kind: "field", field: string }
  | { kind: "availability", dataType: string }
  | { kind: "meta", dataType: string, key: string }

/** What the rows are sorted by: a column, or the number of matching samples of a patient. */
export type SortKey = Column | { kind: "matchingSamples" }

export interface Sort {
  by: SortKey
  descending: boolean
}
