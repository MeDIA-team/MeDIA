import { describe, expect, it } from "vitest"

import { hrefOfLink, linksIn, render, textOf } from "./_render"
import { TopBar } from "./top-bar"

const HREFS = { patients: "/patients?v.sex=male", samples: "/samples?v.sex=male" }

function bar(selectedPatients: number | null, view: "patients" | "samples" = "patients"): string {
  return render(<TopBar view={view} hrefs={HREFS} selectedPatients={selectedPatients} />)
}

describe("TopBar", () => {
  it("links to the two views with the given addresses, and marks the link of the open view", () => {
    const html = bar(null, "samples")
    expect(hrefOfLink(html, "Patients")).toBe("/patients?v.sex=male")
    expect(hrefOfLink(html, "Samples")).toBe("/samples?v.sex=male")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(html))?.[1]).toBe("Samples")
  })

  it("shows the number of selected patients in both views, as a text that a person cannot press", () => {
    expect(textOf(bar(5))).toBe("MeDIA Patients Samples Selected patients: 5")
    expect(textOf(bar(12345, "samples"))).toBe("MeDIA Patients Samples Selected patients: 12,345")
    expect(linksIn(bar(5)).map((link) => link.text)).toEqual(["Patients", "Samples"])
    expect(bar(5)).not.toContain("<button")
  })

  it("shows the number 0 in a light color for no selected patient", () => {
    expect(textOf(bar(0))).toBe("MeDIA Patients Samples Selected patients: 0")
    expect(bar(0)).toContain("text-white/60")
    expect(bar(1)).not.toContain("text-white/60")
  })

  it("shows no number while the page does not know the number", () => {
    expect(textOf(bar(null))).toBe("MeDIA Patients Samples")
  })
})
