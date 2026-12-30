import { describe, expect, it } from "vitest"

import { hrefOfLink, linksIn, render, textOf } from "./_render"
import { TopBar } from "./top-bar"

const HREFS = { patients: "/patients?v.sex=male", samples: "/samples?v.sex=male" }

function bar(view: "patients" | "samples" = "patients"): string {
  return render(<TopBar view={view} hrefs={HREFS} />)
}

describe("TopBar", () => {
  it("links to the two views with the given addresses, and marks the link of the open view", () => {
    const html = bar("samples")
    expect(hrefOfLink(html, "Patients")).toBe("/patients?v.sex=male")
    expect(hrefOfLink(html, "Samples")).toBe("/samples?v.sex=male")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(html))?.[1]).toBe("Samples")
    expect((/<a aria-current="page"[^>]*>([^<]*)</.exec(bar("patients")))?.[1]).toBe("Patients")
  })

  it("has only the name of the app and the two links, and no number of selected patients", () => {
    expect(textOf(bar())).toBe("MeDIA Patients Samples")
    expect(textOf(bar("samples"))).toBe("MeDIA Patients Samples")
    expect(linksIn(bar()).map((link) => link.text)).toEqual(["Patients", "Samples"])
  })
})
