import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { textOf } from "./_render"
import { CountsSummary, formatCount, sectorPath } from "./counts"

describe("formatCount", () => {
  it("separates the thousands with a comma", () => {
    expect([0, 999, 1000, 2168, 1234567].map(formatCount)).toEqual(["0", "999", "1,000", "2,168", "1,234,567"])
  })
})

describe("sectorPath", () => {
  it("starts at the top of the circle, goes clockwise, and ends at the share", () => {
    expect(sectorPath(0.25)).toBe("M 17 17 L 17 2 A 15 15 0 0 1 32.000 17.000 Z")
    expect(sectorPath(0.5)).toBe("M 17 17 L 17 2 A 15 15 0 0 1 17.000 32.000 Z")
    expect(sectorPath(0.75)).toBe("M 17 17 L 17 2 A 15 15 0 1 1 2.000 17.000 Z")
  })

  it("takes the long way around the circle only for more than one half", () => {
    expect(sectorPath(0.5)).toContain(" 0 0 1 ")
    expect(sectorPath(0.5001)).toContain(" 0 1 1 ")
  })

  it("has no outline for no share and for the whole circle, which an arc cannot draw", () => {
    expect([0, 1, -0.1, 1.5, Number.NaN].map(sectorPath)).toEqual([null, null, null, null, null])
  })
})

describe("CountsSummary", () => {
  const counts = { patients: 16, samples: 1019, allPatients: 400, allSamples: 2168 }

  it("shows the matching rows among all rows, with the rows of the view first", () => {
    expect(textOf(renderToStaticMarkup(<CountsSummary view="patients" counts={counts} />))).toBe("16 / 400 patients 1,019 / 2,168 samples")
    expect(textOf(renderToStaticMarkup(<CountsSummary view="samples" counts={counts} />))).toBe("1,019 / 2,168 samples 16 / 400 patients")
  })

  it("draws a part of the circle for a part of the rows, an empty circle for no row, and a full circle for all rows", () => {
    const pies = (matching: number, all: number): string[] => {
      const html = renderToStaticMarkup(<CountsSummary view="patients" counts={{ patients: matching, samples: 0, allPatients: all, allSamples: 0 }} />)
      return [...html.matchAll(/<svg.*?<\/svg>/g)].map(([svg]) => svg)
    }
    const [part] = pies(100, 400)
    expect(part).toContain("<path d=\"M 17 17 L 17 2 A 15 15 0 0 1 32.000 17.000 Z\"")
    expect(part).toContain("fill-white")

    const [none, noRows] = pies(0, 400)
    expect(none).not.toContain("<path")
    expect(none).toContain("fill-white")
    // A database file without a sample has no share.
    expect(noRows).not.toContain("<path")
    expect(noRows).toContain("fill-white")

    const [all] = pies(400, 400)
    expect(all).not.toContain("<path")
    expect(all).toContain("fill-view")
  })
})
