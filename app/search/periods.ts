/**
 * The periods that the condition of a `date` field offers. Each period ends today.
 *
 * A period sets the lower limit of the range to a date, and the URL has the date and not
 * the period. Therefore, the same URL shows the same rows on a later day.
 */
export const DATE_PERIODS: readonly { name: string, months: number }[] = [
  { name: "1 month", months: 1 },
  { name: "6 months", months: 6 },
  { name: "1 year", months: 12 },
  { name: "5 years", months: 60 },
]

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0")
}

/** The date of a time in the time zone of the browser, in the form `YYYY-MM-DD`. A person reads "today" in the own time zone. */
export function localDate(time: Date): string {
  return `${pad(time.getFullYear(), 4)}-${pad(time.getMonth() + 1, 2)}-${pad(time.getDate(), 2)}`
}

function daysOfMonth(year: number, month: number): number {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31
}

/**
 * The date that is a number of months before a date, in the form `YYYY-MM-DD`.
 *
 * The result has the same day of the month. A month can be shorter than the day, for
 * example 1 month before March 31. The result is then the last day of that month, so
 * that the period never starts later than a person asked for.
 */
export function monthsBefore(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number)
  const count = year * 12 + (month - 1) - months
  const [toYear, toMonth] = [Math.floor(count / 12), count % 12 + 1]
  return `${pad(toYear, 4)}-${pad(toMonth, 2)}-${pad(Math.min(day, daysOfMonth(toYear, toMonth)), 2)}`
}

/**
 * Whether the text of a date input is a limit that a view searches for before a person
 * leaves the input: an empty text, or a date with a year of four digits.
 *
 * A date input fills the year from the right. A person who enters 2026 gives the years
 * 0002, 0020, and 0202 before, and each of them is a date.
 */
export function isWholeDay(text: string): boolean {
  return text === "" || /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(text)
}
