import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { TreeMark } from "./tree-mark"

describe("TreeMark", () => {
  it("is the same triangle for an open item and for a closed item, and only the triangle of an open item is turned to point down", () => {
    const open = renderToStaticMarkup(<TreeMark open />)
    const closed = renderToStaticMarkup(<TreeMark open={false} />)
    const path = (html: string): string => /<path[^>]*>/.exec(html)?.[0] ?? ""
    expect(path(open)).not.toBe("")
    expect(path(open)).toBe(path(closed))
    expect(open).toContain("rotate-90")
    expect(closed).not.toContain("rotate")
  })

  it("is not a part of the page for a reader who does not see the page, because the button of the item tells whether the item is open", () => {
    expect(renderToStaticMarkup(<TreeMark open />)).toContain("aria-hidden=\"true\"")
    expect(renderToStaticMarkup(<TreeMark open={false} />)).toContain("aria-hidden=\"true\"")
  })
})
