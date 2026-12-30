import * as fc from "fast-check"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { textOf } from "./_render"
import { CountsSummary, countsSentence, drawnShare, formatCount, sectorPath } from "./counts"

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

  const sentence = "16 of 400 patients and 1,019 of 2,168 samples match the conditions."

  it("shows the matching rows among all rows, with the patients first in both views, so that a number keeps its place", () => {
    for (const view of ["patients", "samples"] as const) {
      expect(textOf(renderToStaticMarkup(<CountsSummary view={view} counts={counts} />))).toBe(`16 / 400 patients 1,019 / 2,168 samples ${sentence}`)
    }
  })

  it("gives the color of the view only to the number of the rows of the view", () => {
    const colored = (view: "patients" | "samples"): boolean[] => [...renderToStaticMarkup(<CountsSummary view={view} counts={counts} />).matchAll(/<b class="([^"]*)"/g)].map(([, classes = ""]) => classes.split(" ").includes("text-view"))
    expect(colored("patients")).toEqual([true, false])
    expect(colored("samples")).toEqual([false, true])
  })

  it("has the counts as one sentence in a status that only a reader who does not see the page meets", () => {
    const html = renderToStaticMarkup(<CountsSummary view="samples" counts={counts} />)
    expect(html).toContain(`<p role="status" class="sr-only">${sentence}</p>`)
  })

  it("draws a very small part of the rows larger than no row, and a part close to all rows smaller than all rows", () => {
    const pie = (matching: number): string => /<svg.*?<\/svg>/.exec(renderToStaticMarkup(<CountsSummary view="patients" counts={{ patients: matching, samples: 0, allPatients: 100000, allSamples: 0 }} />))?.[0] ?? ""
    // 0.03 of the circle and 0.97 of the circle.
    expect(pie(1)).toContain("A 15 15 0 0 1 19.811 2.266 Z")
    expect(pie(99999)).toContain("A 15 15 0 1 1 14.189 2.266 Z")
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

describe("countsSentence", () => {
  it("has the matching rows among all rows of patients and then of samples, with a comma between the thousands", () => {
    expect(countsSentence({ patients: 25, samples: 43, allPatients: 1000, allSamples: 5881 })).toBe("25 of 1,000 patients and 43 of 5,881 samples match the conditions.")
  })
})

describe("drawnShare", () => {
  it("keeps no row and all rows, and moves a share close to an end away from the end", () => {
    expect([0, 0.000001, 0.0299, 0.03, 0.5, 0.97, 0.9701, 0.999999, 1].map(drawnShare)).toEqual([0, 0.03, 0.03, 0.03, 0.5, 0.97, 0.97, 0.97, 1])
  })

  it("is 0 for a value below 0 or for no number, and 1 for a value above 1", () => {
    expect([-0.5, Number.NaN, 1.5].map(drawnShare)).toEqual([0, 0, 1])
  })

  it("is between 0.03 and 0.97 for each share above 0 and below 1, and does not get smaller for a larger share", async () => {
    const share = fc.double({ min: 0, max: 1, minExcluded: true, maxExcluded: true, noNaN: true })
    await fc.assert(fc.property(share, share, (a, b) => {
      const [low, high] = a <= b ? [a, b] : [b, a]
      expect(drawnShare(low)).toBeGreaterThanOrEqual(0.03)
      expect(drawnShare(high)).toBeLessThanOrEqual(0.97)
      expect(drawnShare(low)).toBeLessThanOrEqual(drawnShare(high))
    }))
  })
})
