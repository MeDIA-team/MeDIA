import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { attributeOf, iconsIn, textOf } from "./_render"
import { Problem } from "./problem"

describe("Problem", () => {
  it("is an alert with an icon and the text, so that the color is not the only sign of a problem", () => {
    const html = renderToStaticMarkup(<Problem>Enter a whole number.</Problem>)
    expect(attributeOf(html, "p", "role")).toBe("alert")
    expect(iconsIn(html)).toEqual(["triangle-alert"])
    expect(textOf(html)).toBe("Enter a whole number.")
  })

  it("has the id of the text for the control that the text describes, only with an id", () => {
    expect(attributeOf(renderToStaticMarkup(<Problem id="range-problem">A problem.</Problem>), "p", "id")).toBe("range-problem")
    expect(attributeOf(renderToStaticMarkup(<Problem>A problem.</Problem>), "p", "id")).toBeUndefined()
  })
})
