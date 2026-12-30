import { describe, expect, it } from "vitest"

import { iconsIn, linksIn, render, textOf } from "./_render"
import { CHOOSER_SIDE, Chooser, menuItemClass } from "./menu"

function chooser(beside = false): string {
  return render(
    <Chooser label="Rows per page" value="30" beside={beside ? <a href="/side" className={CHOOSER_SIDE}>side</a> : undefined}>
      <a href="/10" className={menuItemClass(false)}>10</a>
      <a href="/30" aria-current="true" className={menuItemClass(true)}>30</a>
    </Chooser>,
  )
}

/** The classes of the first element with the tag. */
function classOf(html: string, tag: string): string {
  return new RegExp(`<${tag}\\b[^>]*class="([^"]*)"`).exec(html)?.[1] ?? ""
}

describe("Chooser", () => {
  it("shows what a person chooses next to the control, and the choice of the view now in the control, with an arrow", () => {
    const html = chooser()
    const summary = /<summary\b[^>]*>(.*?)<\/summary>/s.exec(html)?.[1] ?? ""
    expect(textOf(html.slice(0, html.indexOf("<details")))).toBe("Rows per page")
    expect(textOf(summary)).toBe("30")
    expect(iconsIn(summary)).toEqual(["chevron-down"])
  })

  it("names the control with what a person chooses and the choice, for a reader who does not see the page", () => {
    expect(/<summary\b[^>]*aria-label="([^"]*)"/.exec(chooser())?.[1]).toBe("Rows per page: 30")
  })

  it("is closed at first, and has the links of the choices in the part that the control opens", () => {
    const html = chooser()
    expect(/<details\b[^>]*>/.exec(html)?.[0]).not.toContain("open")
    const list = /<\/summary>(.*)<\/details>/s.exec(html)?.[1] ?? ""
    expect(linksIn(list)).toEqual([{ text: "10", href: "/10" }, { text: "30", href: "/30" }])
  })

  it("has one line around the control and the control next to it, and round ends only at the outside", () => {
    const alone = chooser()
    const together = chooser(true)
    expect(classOf(alone, "summary")).toContain("rounded-full")
    expect(classOf(together, "summary")).toContain("rounded-l-full")
    expect(classOf(together, "summary")).not.toContain("rounded-full")
    expect(CHOOSER_SIDE).toContain("rounded-r-full")
    // The line is the line of the part around the two controls.
    expect(classOf(together, "summary")).not.toMatch(/(^| )border( |$)/)
    expect(together.indexOf("</details>")).toBeLessThan(together.indexOf("href=\"/side\""))
  })
})

describe("menuItemClass", () => {
  it("is bold in the color of the view only for the choice of the view now", () => {
    expect(menuItemClass(true)).toContain("font-bold")
    expect(menuItemClass(true)).toContain("text-view")
    expect(menuItemClass(false)).not.toContain("font-bold")
    expect(menuItemClass(false)).not.toContain("text-view ")
  })
})
