import type { KeyboardEvent } from "react"
import { describe, expect, it } from "vitest"

import { ButtonLink } from "./button"
import { pressWithSpace } from "./keys"

/** The calls that the handler of a key makes for a key on a link. */
function callsFor(key: string): string[] {
  const calls: string[] = []
  pressWithSpace({
    key,
    preventDefault: () => calls.push("preventDefault"),
    currentTarget: { click: () => calls.push("click") },
  } as unknown as KeyboardEvent<HTMLAnchorElement>)
  return calls
}

describe("pressWithSpace", () => {
  it("presses the link after the Space key, and stops the scroll of the page", () => {
    expect(callsFor(" ")).toEqual(["preventDefault", "click"])
  })

  it("leaves every other key to the browser, which follows a link after the Enter key itself", () => {
    for (const key of ["Enter", "Tab", "ArrowDown", "Spacebar", "a", ""]) expect(callsFor(key)).toEqual([])
  })
})

describe("ButtonLink", () => {
  it("is pressed with the Space key, as a button", () => {
    // The HTML of a string has no handler, so the test reads the element of the link.
    expect(ButtonLink({ to: "/samples", children: "Samples" }).props).toMatchObject({ onKeyDown: pressWithSpace })
  })
})
