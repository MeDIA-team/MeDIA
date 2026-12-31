import { describe, expect, it } from "vitest"

import { attributeOf, buttonsIn, iconsIn, linksIn, reasonIn, render, textOf, togglesIn } from "./_render"
import { Button, ButtonLink, MoreButton, buttonClass, segmentClass } from "./button"
import { Icon } from "./icon"

describe("buttonClass", () => {
  it("has a line in the color of the view for each look, and the color of the view fills only the look fill", () => {
    for (const size of ["sm", "xs", "2xs"] as const) {
      expect(buttonClass("outline", size)).toContain("border-view")
      expect(buttonClass("outline", size)).toContain("bg-white")
      expect(buttonClass("fill", size)).toContain("border-view")
      expect(buttonClass("fill", size)).toContain("bg-view ")
      expect(buttonClass("outline", size)).not.toContain("bg-view ")
    }
  })

  it("has no color of the view and no pointer of a control for a control that a person cannot press", () => {
    for (const look of ["fill", "outline"] as const) {
      const classes = buttonClass(look, "sm", false)
      expect(classes).toContain("cursor-not-allowed")
      expect(classes).toContain("border-gray-300")
      expect(classes).not.toContain("border-view")
      expect(classes).not.toContain("cursor-pointer")
      expect(classes).not.toContain("hover:")
    }
  })
})

describe("segmentClass", () => {
  it("fills only the selected choice, and each choice has a line in the color of the view", () => {
    expect(segmentClass(true)).toContain("bg-view ")
    expect(segmentClass(false)).not.toContain("bg-view ")
    expect(segmentClass(false)).toContain("bg-white")
    expect(segmentClass(true)).toContain("border-view")
    expect(segmentClass(false)).toContain("border-view")
  })
})

describe("Button", () => {
  it("is a button with the text, with the look outline if the look is not given", () => {
    const html = render(<Button>Undo</Button>)
    expect(buttonsIn(html)).toEqual([{ text: "Undo", enabled: true, icons: [] }])
    expect(attributeOf(html, "button", "type")).toBe("button")
    expect(attributeOf(html, "button", "class")).toBe(buttonClass("outline", "sm"))
    expect(attributeOf(render(<Button look="fill" size="xs">Undo</Button>), "button", "class")).toBe(buttonClass("fill", "xs"))
  })

  it("submits a form only with the type submit", () => {
    expect(attributeOf(render(<Button type="submit">Export</Button>), "button", "type")).toBe("submit")
  })

  it("has the icon before the text, and the trailing icon after the text", () => {
    const html = render(<Button icon="download" trailingIcon="chevron-down">Export</Button>)
    expect(buttonsIn(html)[0]?.icons).toEqual(["download", "chevron-down"])
    expect(html.indexOf("data-icon=\"download\"")).toBeLessThan(html.indexOf("Export"))
    expect(html.indexOf("data-icon=\"chevron-down\"")).toBeGreaterThan(html.indexOf("Export"))
  })

  it("shows a turning mark in place of its icon while the button waits, and tells a reader who does not see the page", () => {
    const html = render(<Button icon="list-checks" trailingIcon="chevron-down" busy>Select all</Button>)
    expect(buttonsIn(html)[0]?.icons).toEqual(["loader", "chevron-down"])
    expect(html).toContain("animate-spin")
    expect(attributeOf(html, "button", "aria-busy")).toBe("true")
    expect(attributeOf(render(<Button icon="list-checks">Select all</Button>), "button", "aria-busy")).toBeUndefined()
  })

  it("cannot be pressed with disabled, has no reason without a sentence, and is alone in its place", () => {
    const html = render(<Button disabled>Select all 0</Button>)
    expect(buttonsIn(html)).toEqual([{ text: "Select all 0", enabled: false, icons: [] }])
    expect(reasonIn(html)).toBeNull()
    expect(html.startsWith("<button")).toBe(true)
    expect(attributeOf(html, "button", "class")).toContain("cursor-not-allowed")
  })

  it("shows the reason of a button that a person cannot press, in a part that the pointer and the keyboard reach, and names the reason", () => {
    const html = render(<Button disabled="The table has no column.">Export</Button>)
    expect(buttonsIn(html)).toEqual([{ text: "Export", enabled: false, icons: [] }])
    expect(reasonIn(html)).toBe("The table has no column.")
    // A button that a person cannot press has no event of the pointer and no focus, so the part around the button has them.
    expect(attributeOf(html, "span", "tabindex")).toBe("0")
    expect(attributeOf(html, "button", "class")).toContain("pointer-events-none")
    const reasonId = /<span\b[^>]*\bid="([^"]*)"[^>]*role="tooltip"/.exec(html)?.[1]
    expect(reasonId).not.toBeUndefined()
    expect(attributeOf(html, "button", "aria-describedby")).toBe(reasonId)
    expect(attributeOf(html, "span", "aria-describedby")).toBe(reasonId)
  })

  it("does not show the reason before the pointer is on the button or the button has the focus", () => {
    const reason = /<span\b[^>]*role="tooltip"[^>]*>/.exec(render(<Button disabled="A reason.">Export</Button>))?.[0] ?? ""
    expect(reason).toContain(" hidden ")
    expect(reason).toContain("group-hover/reason:block")
    expect(reason).toContain("group-focus-visible/reason:block")
  })

  it("starts the reason at the left side of the button, or at the right side for a button at the right end of a line", () => {
    const reason = (html: string): string => /<span\b[^>]*role="tooltip"[^>]*>/.exec(html)?.[0] ?? ""
    expect(reason(render(<Button disabled="A reason.">Export</Button>))).toContain("left-0")
    expect(reason(render(<Button disabled="A reason." reasonAt="right">Export</Button>))).toContain("right-0")
    expect(reason(render(<Button disabled="A reason." reasonAt="right">Export</Button>))).not.toContain("left-0")
  })

  it("has the label as the name of a button without a text", () => {
    const html = render(<Button icon="x" label="Remove" />)
    expect(buttonsIn(html)).toEqual([{ text: "Remove", enabled: true, icons: ["x"] }])
  })
})

describe("ButtonLink", () => {
  it("is a link to the address with the look of a button", () => {
    const html = render(<ButtonLink to="/samples?selected=1" look="fill" trailingIcon="arrow-right">Samples</ButtonLink>)
    expect(linksIn(html)).toEqual([{ text: "Samples", href: "/samples?selected=1" }])
    expect(attributeOf(html, "a", "class")).toBe(buttonClass("fill", "sm"))
    expect(iconsIn(html)).toEqual(["arrow-right"])
    expect(html).not.toContain("<button")
  })

  it("has a longer name for a reader who does not see the page only with a label", () => {
    expect(attributeOf(render(<ButtonLink to="/a" label="Show samples of the selected patients">Show samples</ButtonLink>), "a", "aria-label")).toBe("Show samples of the selected patients")
    expect(attributeOf(render(<ButtonLink to="/a">Show samples</ButtonLink>), "a", "aria-label")).toBeUndefined()
  })

  it("has the look outline and the size of a line above the table if they are not given", () => {
    expect(attributeOf(render(<ButtonLink to="/a" icon="x">Clear all</ButtonLink>), "a", "class")).toBe(buttonClass("outline", "sm"))
    expect(attributeOf(render(<ButtonLink to="/a" size="xs">Clear all</ButtonLink>), "a", "class")).toBe(buttonClass("outline", "xs"))
  })
})

describe("MoreButton", () => {
  const more = (open: boolean): string => render(<MoreButton open={open} more={4} onPress={() => undefined} />)

  it("tells how many items a closed list does not show, and turns the arrow only for an open list", () => {
    expect(togglesIn(more(false))).toEqual([{ text: "4 more", open: false }])
    expect(togglesIn(more(true))).toEqual([{ text: "Show less", open: true }])
    expect(attributeOf(more(false), "svg", "class")).not.toContain("rotate")
    expect(attributeOf(more(true), "svg", "class")).toContain("-rotate-90")
  })

  it("is a bold text in the color of the view without a line, and has the font of the view also in a cell with another font", () => {
    const classes = attributeOf(more(false), "button", "class")
    expect(classes).toContain("font-semibold")
    expect(classes).toContain("text-view")
    expect(classes).toContain("font-sans")
    expect(classes).not.toContain("border")
  })
})

describe("Icon", () => {
  it("is not a part of the page for a reader who does not see the page, and has the color of the text", () => {
    const html = render(<Icon name="download" />)
    expect(html).toContain("aria-hidden=\"true\"")
    expect(html).toContain("stroke=\"currentColor\"")
    expect(iconsIn(html)).toEqual(["download"])
    expect(textOf(html)).toBe("")
  })
})
