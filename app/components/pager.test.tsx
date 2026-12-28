import { describe, expect, it } from "vitest"

import { emptyState, withTable, type UrlState } from "~/search/state"

import { hrefOfLink, linksIn, render, textOf } from "./_render"
import { Pager } from "./pager"

/** A state with a condition and a table of the other view, which every link of the pager keeps. */
function stateOf(page: number, pageSize: 10 | 30 | 100 = 30): UrlState {
  const state: UrlState = { ...emptyState(), values: [{ field: "sex", values: ["male"], noValue: false }] }
  return withTable(withTable(state, "patients", { page: 7 }), "samples", { page, pageSize })
}

function pager(page: number, lastPage: number, total: number, pageSize: 10 | 30 | 100 = 30): string {
  return render(<Pager view="samples" state={stateOf(page, pageSize)} page={page} lastPage={lastPage} total={total} />)
}

describe("Pager", () => {
  it("shows the rows of the page among all rows", () => {
    expect(textOf(pager(1, 34, 1019))).toContain("1–30 of 1,019")
    expect(textOf(pager(2, 34, 1019))).toContain("31–60 of 1,019")
    expect(textOf(pager(34, 34, 1019))).toContain("991–1,019 of 1,019")
    expect(textOf(pager(3, 3, 25, 10))).toContain("21–25 of 25")
    expect(textOf(pager(2, 2, 20, 10))).toContain("11–20 of 20")
  })

  it("shows no row for a table without a row", () => {
    const html = pager(1, 1, 0)
    expect(textOf(html)).toContain("0–0 of 0")
    expect(textOf(html)).toContain("Page 1 of 1")
    expect(linksIn(html).map((link) => link.text)).toEqual(["10", "100"])
  })

  it("links to the first page, the page before, the page after, and the last page", () => {
    const html = pager(5, 34, 1019)
    expect(textOf(html)).toContain("Page 5 of 34")
    expect(hrefOfLink(html, "First")).toBe("/samples?v.sex=male&p.page=7")
    expect(hrefOfLink(html, "Previous")).toBe("/samples?v.sex=male&p.page=7&s.page=4")
    expect(hrefOfLink(html, "Next")).toBe("/samples?v.sex=male&p.page=7&s.page=6")
    expect(hrefOfLink(html, "Last")).toBe("/samples?v.sex=male&p.page=7&s.page=34")
  })

  it("has no link to a page before the first page and no link to a page after the last page", () => {
    expect(linksIn(pager(1, 34, 1019)).map((link) => link.text)).toEqual(["10", "100", "Next", "Last"])
    expect(linksIn(pager(34, 34, 1019)).map((link) => link.text)).toEqual(["10", "100", "First", "Previous"])
  })

  it("links to the other numbers of rows of a page, and each link starts at the first page", () => {
    const html = pager(5, 34, 1019)
    expect(linksIn(html).slice(0, 2)).toEqual([
      { text: "10", href: "/samples?v.sex=male&p.page=7&s.size=10" },
      { text: "100", href: "/samples?v.sex=male&p.page=7&s.size=100" },
    ])
    expect(linksIn(pager(5, 102, 1019, 10)).slice(0, 2)).toEqual([
      { text: "30", href: "/samples?v.sex=male&p.page=7" },
      { text: "100", href: "/samples?v.sex=male&p.page=7&s.size=100" },
    ])
  })

  it("uses the page of the rows, and not a page of the state after the last page", () => {
    const html = render(<Pager view="samples" state={stateOf(99)} page={34} lastPage={34} total={1019} />)
    expect(textOf(html)).toContain("991–1,019 of 1,019")
    expect(hrefOfLink(html, "Previous")).toBe("/samples?v.sex=male&p.page=7&s.page=33")
  })
})
