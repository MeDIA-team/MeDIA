import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { emptyState, withTable, type UrlState } from "~/search/state"

import { hrefOfLabel, hrefOfLink, iconsIn, linksIn, render, textOf } from "./_render"
import { Pager, pageWindow } from "./pager"

/** A state with a condition and a table of the other view, which every link of the pager keeps. */
function stateOf(page: number, pageSize: 10 | 30 | 100 = 30): UrlState {
  const state: UrlState = { ...emptyState(), values: [{ field: "sex", values: ["male"], noValue: false }] }
  return withTable(withTable(state, "patients", { page: 7 }), "samples", { page, pageSize })
}

function pager(page: number, lastPage: number, total: number, pageSize: 10 | 30 | 100 = 30, place: "above" | "below" = "above"): string {
  return render(<Pager view="samples" state={stateOf(page, pageSize)} place={place} page={page} lastPage={lastPage} total={total} />)
}

/** The HTML of the links to the pages. */
function pagesOf(html: string): string {
  return /<nav\b[^>]*>(.*?)<\/nav>/s.exec(html)?.[1] ?? ""
}

/** The link of the current page, or `undefined` for HTML without such a link. */
function currentOf(html: string): string | undefined {
  return /<a\b[^>]*aria-current="page"[^>]*>(.*?)<\/a>/s.exec(pagesOf(html))?.[1]
}

/** The text of the rows of the page among all rows. */
function rangeOf(html: string): string {
  return textOf(/<p\b[^>]*>(.*?)<\/p>/s.exec(html)?.[1] ?? "")
}

describe("pageWindow", () => {
  it("has every page of a table with a few pages", () => {
    expect(pageWindow(1, 1)).toEqual([1])
    expect(pageWindow(2, 3)).toEqual([1, 2, 3])
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it("has the three pages on each side of the page, and then the pages at the steps 7, 15, 31, and so on, with the first page and the last page", () => {
    expect(pageWindow(1, 34)).toEqual([1, 2, 3, 4, 8, 16, 32, 34])
    expect(pageWindow(1, 22)).toEqual([1, 2, 3, 4, 8, 16, 22])
    expect(pageWindow(34, 34)).toEqual([1, 3, 19, 27, 31, 32, 33, 34])
    expect(pageWindow(100, 197)).toEqual([1, 37, 69, 85, 93, 97, 98, 99, 100, 101, 102, 103, 107, 115, 131, 163, 197])
    expect(pageWindow(17, 34)).toEqual([1, 2, 10, 14, 15, 16, 17, 18, 19, 20, 24, 32, 34])
  })

  it("has no page for a table without a page, and the last page stands for a page after the last page", () => {
    expect(pageWindow(1, 0)).toEqual([])
    expect(pageWindow(99, 34)).toEqual(pageWindow(34, 34))
    expect(pageWindow(0, 34)).toEqual(pageWindow(1, 34))
  })

  it("has the first page, the last page, the page, and the pages next to the page, one time each and in ascending order, and the number of pages grows with the logarithm of the number of pages", async () => {
    await fc.assert(fc.property(fc.integer({ min: 1, max: 1000000 }), fc.integer({ min: 1, max: 1000000 }), (a, b) => {
      const [page, lastPage] = [Math.min(a, b), Math.max(a, b)]
      const pages = pageWindow(page, lastPage)
      for (const needed of [1, page - 3, page - 2, page - 1, page, page + 1, page + 2, page + 3, lastPage]) {
        if (needed >= 1 && needed <= lastPage) expect(pages).toContain(needed)
      }
      expect(pages.every((item) => Number.isInteger(item) && item >= 1 && item <= lastPage)).toBe(true)
      expect(pages).toEqual([...new Set(pages)].sort((x, y) => x - y))
      // Three pages on each side, two pages for each step that doubles, and the first page, the page, and the last page.
      expect(pages.length).toBeLessThanOrEqual(9 + 2 * Math.ceil(Math.log2(lastPage + 1)))
    }))
  })

  it("reaches each page of a long table from each other page in a few presses", () => {
    // The number of presses from the first page to each page of 589 pages, which is the Samples view of the synthetic data with 10 rows of a page.
    const lastPage = 589
    const presses = new Map([[1, 0]])
    let reached = [1]
    while (presses.size < lastPage) {
      const next: number[] = []
      for (const from of reached) {
        for (const to of pageWindow(from, lastPage)) {
          if (presses.has(to)) continue
          presses.set(to, (presses.get(from) ?? 0) + 1)
          next.push(to)
        }
      }
      expect(next.length).toBeGreaterThan(0)
      reached = next
    }
    expect(Math.max(...presses.values())).toBeLessThanOrEqual(5)
  })
})

describe("Pager", () => {
  it("shows the rows of the page among all rows", () => {
    expect(rangeOf(pager(1, 34, 1019))).toBe("1–30 / 1,019")
    expect(rangeOf(pager(2, 34, 1019))).toBe("31–60 / 1,019")
    expect(rangeOf(pager(34, 34, 1019))).toBe("991–1,019 / 1,019")
    expect(rangeOf(pager(3, 3, 25, 10))).toBe("21–25 / 25")
    expect(rangeOf(pager(2, 2, 20, 10))).toBe("11–20 / 20")
    expect(rangeOf(pager(1, 1, 1))).toBe("1–1 / 1")
  })

  it("tells that the table has no row, with the kind of row of the view, and has no link", () => {
    const html = pager(1, 1, 0)
    expect(rangeOf(html)).toBe("0 samples")
    expect(linksIn(html)).toEqual([])
    expect(rangeOf(render(<Pager view="patients" state={stateOf(1)} place="above" page={1} lastPage={1} total={0} />))).toBe("0 patients")
  })

  it("has no link for a table of one page", () => {
    const html = pager(1, 1, 25)
    expect(rangeOf(html)).toBe("1–25 / 25")
    expect(linksIn(html)).toEqual([])
    expect(html).not.toContain("<nav")
  })

  it("links to each page of its list with the number of the page, and marks the link of the current page", () => {
    const html = pager(5, 34, 1019)
    expect(textOf(pagesOf(html))).toBe("1 2 3 4 5 6 7 8 12 20 34")
    expect(hrefOfLink(pagesOf(html), "1")).toBe("/samples?v.sex=male&p.page=7")
    expect(hrefOfLink(pagesOf(html), "4")).toBe("/samples?v.sex=male&p.page=7&s.page=4")
    expect(hrefOfLink(pagesOf(html), "34")).toBe("/samples?v.sex=male&p.page=7&s.page=34")
    expect(currentOf(html)).toBe("5")
    // The link of the current page is filled with the color of the view, and the other links are not.
    const filled = [...pagesOf(html).matchAll(/<a\b[^>]*class="([^"]*)"[^>]*>([^<]*)<\/a>/g)].filter(([, classes = ""]) => classes.split(" ").includes("bg-view")).map(([, , text]) => text)
    expect(filled).toEqual(["5"])
    // The link of the current page leads to the same page.
    expect(hrefOfLink(pagesOf(html), "5")).toBe("/samples?v.sex=male&p.page=7&s.page=5")
  })

  it("links to the page before and to the page after with an arrow, and each link has a name for a reader who does not see the page", () => {
    const html = pager(5, 34, 1019)
    expect(hrefOfLabel(html, "Previous page")).toBe("/samples?v.sex=male&p.page=7&s.page=4")
    expect(hrefOfLabel(html, "Next page")).toBe("/samples?v.sex=male&p.page=7&s.page=6")
    expect(iconsIn(pagesOf(html))).toEqual(["chevron-left", "chevron-right"])
  })

  it("has no link to a page before the first page and no link to a page after the last page", () => {
    const labels = (html: string): string[] => [...html.matchAll(/<a\b[^>]*aria-label="([^"]*)"/g)].map(([, label = ""]) => label)
    expect(labels(pager(1, 34, 1019))).toEqual(["Next page"])
    expect(labels(pager(34, 34, 1019))).toEqual(["Previous page"])
    expect(labels(pager(5, 34, 1019))).toEqual(["Previous page", "Next page"])
  })

  it("shows a large number of a page with separators", () => {
    expect(textOf(pagesOf(pager(59999, 59999, 599985, 10)))).toContain("59,996 59,997 59,998 59,999")
    expect(currentOf(pager(59999, 59999, 599985, 10))).toBe("59,999")
  })

  it("is the same above the table and below the table, and names the two lists of pages with their places", () => {
    const [above, below] = [pager(5, 34, 1019), pager(5, 34, 1019, 30, "below")]
    expect(pagesOf(below)).toBe(pagesOf(above))
    expect(rangeOf(below)).toBe(rangeOf(above))
    expect(above).toContain("aria-label=\"Pages above the table\"")
    expect(below).toContain("aria-label=\"Pages below the table\"")
  })

  it("uses the page of the rows, and not a page of the state after the last page", () => {
    const html = render(<Pager view="samples" state={stateOf(99)} place="above" page={34} lastPage={34} total={1019} />)
    expect(rangeOf(html)).toBe("991–1,019 / 1,019")
    expect(hrefOfLabel(html, "Previous page")).toBe("/samples?v.sex=male&p.page=7&s.page=33")
    expect(currentOf(html)).toBe("34")
  })
})
