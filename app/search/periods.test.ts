import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { DATE_PERIODS, isWholeDay, localDate, monthsBefore } from "./periods"

describe("DATE_PERIODS", () => {
  it("has the periods of 1 month, 6 months, 1 year, and 5 years, from the shortest period to the longest period", () => {
    expect(DATE_PERIODS).toEqual([{ name: "1 month", months: 1 }, { name: "6 months", months: 6 }, { name: "1 year", months: 12 }, { name: "5 years", months: 60 }])
  })
})

describe("localDate", () => {
  it("is the date of the clock of the time zone, with a year of four digits and a month and a day of two digits", () => {
    expect(localDate(new Date(2026, 11, 30, 9, 30))).toBe("2026-12-30")
    expect(localDate(new Date(2027, 0, 5, 0, 0, 0))).toBe("2027-01-05")
    expect(localDate(new Date(2027, 0, 5, 23, 59, 59))).toBe("2027-01-05")
  })
})

describe("monthsBefore", () => {
  it("is the same day of the month, the number of months before", () => {
    expect(monthsBefore("2026-12-30", 1)).toBe("2026-11-30")
    expect(monthsBefore("2026-12-30", 6)).toBe("2026-06-30")
    expect(monthsBefore("2026-12-30", 12)).toBe("2025-12-30")
    expect(monthsBefore("2026-12-30", 60)).toBe("2021-12-30")
    expect(monthsBefore("2026-12-30", 0)).toBe("2026-12-30")
  })

  it("continues in the year before for a month before January", () => {
    expect(monthsBefore("2027-01-15", 1)).toBe("2026-12-15")
    expect(monthsBefore("2027-03-15", 6)).toBe("2026-09-15")
    expect(monthsBefore("2027-01-01", 13)).toBe("2025-12-01")
  })

  it("is the last day of a month that is shorter than the day", () => {
    expect(monthsBefore("2027-03-31", 1)).toBe("2027-02-28")
    expect(monthsBefore("2027-03-29", 1)).toBe("2027-02-28")
    expect(monthsBefore("2027-03-28", 1)).toBe("2027-02-28")
    expect(monthsBefore("2027-05-31", 1)).toBe("2027-04-30")
    expect(monthsBefore("2027-12-31", 6)).toBe("2027-06-30")
  })

  it("has February 29 only in a leap year", () => {
    expect(monthsBefore("2028-03-31", 1)).toBe("2028-02-29")
    expect(monthsBefore("2028-02-29", 12)).toBe("2027-02-28")
    expect(monthsBefore("2028-02-29", 48)).toBe("2024-02-29")
    expect(monthsBefore("2100-03-31", 1)).toBe("2100-02-28")
    expect(monthsBefore("2000-03-31", 1)).toBe("2000-02-29")
  })

  it("is a date of the calendar that is the number of months before, on the same day or on the last day of a shorter month", async () => {
    const dates = fc.tuple(fc.integer({ min: 1900, max: 2200 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 31 }))
      .filter(([year, month, day]) => new Date(Date.UTC(year, month - 1, day)).getUTCMonth() === month - 1)
    await fc.assert(fc.property(dates, fc.integer({ min: 0, max: 1200 }), ([year, month, day], months) => {
      const pad = (value: number, length: number): string => String(value).padStart(length, "0")
      const result = monthsBefore(`${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`, months)
      const [toYear = 0, toMonth = 0, toDay = 0] = result.split("-").map(Number)
      expect(result).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
      // The calendar of the platform has the date, and the last day of the month.
      const lastDay = new Date(Date.UTC(toYear, toMonth, 0)).getUTCDate()
      expect(toDay).toBeLessThanOrEqual(lastDay)
      expect((year * 12 + month) - (toYear * 12 + toMonth)).toBe(months)
      expect(toDay).toBe(Math.min(day, lastDay))
    }))
  })
})

describe("isWholeDay", () => {
  it("is true for an empty text and for a date with a year of four digits", () => {
    expect(isWholeDay("")).toBe(true)
    expect(isWholeDay("2026-12-30")).toBe(true)
    expect(isWholeDay("1000-01-01")).toBe(true)
    expect(isWholeDay("9999-12-31")).toBe(true)
  })

  it("is false for the dates that a date input has while a person enters the digits of a year", () => {
    expect(isWholeDay("0002-12-30")).toBe(false)
    expect(isWholeDay("0020-12-30")).toBe(false)
    expect(isWholeDay("0202-12-30")).toBe(false)
    expect(isWholeDay("0999-12-31")).toBe(false)
  })

  it("is false for a text that is not a date in the form of a date input", () => {
    expect(isWholeDay("2026-12")).toBe(false)
    expect(isWholeDay("20261230")).toBe(false)
    expect(isWholeDay("12026-12-30")).toBe(false)
    expect(isWholeDay(" 2026-12-30")).toBe(false)
  })
})
