import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createRoutesStub } from "react-router"

/** The HTML of an element at an address. A link needs a router, so the element is the page of a router. */
export function render(element: ReactNode, path = "/"): string {
  const Stub = createRoutesStub([{ path: "/*", Component: () => element }])
  return renderToStaticMarkup(<Stub initialEntries={[path]} />)
}

function decode(html: string): string {
  return html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", "\"").replaceAll("&#x27;", "'").replaceAll("&amp;", "&")
}

/** The text that a reader sees: the HTML without the tags, with one space between two elements. */
export function textOf(html: string): string {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

export interface RenderedLink {
  text: string
  href: string
}

/** The links of the HTML, in the order of the HTML. */
export function linksIn(html: string): RenderedLink[] {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(([, attributes = "", content = ""]) => ({
    text: textOf(content),
    href: decode(/\bhref="([^"]*)"/.exec(attributes)?.[1] ?? ""),
  }))
}

/** The address of the link with the text. The test fails if the HTML does not have exactly one such link. */
export function hrefOfLink(html: string, text: string): string {
  const found = linksIn(html).filter((link) => link.text === text)
  if (found.length !== 1) throw new Error(`The HTML has ${found.length} links with the text ${JSON.stringify(text)}.`)
  return found[0]?.href ?? ""
}

/** The address of the link with the label for a reader who does not see the page. The test fails if the HTML does not have exactly one such link. */
export function hrefOfLabel(html: string, label: string): string {
  const found = [...html.matchAll(/<a\b([^>]*)>/g)].map(([, attributes = ""]) => attributes).filter((attributes) => attribute(attributes, "aria-label") === label)
  if (found.length !== 1) throw new Error(`The HTML has ${found.length} links with the label ${JSON.stringify(label)}.`)
  return attribute(found[0] ?? "", "href")
}

export interface RenderedChoice {
  text: string
  href: string
  checked: boolean
  /** The text of the count next to the choice, or the empty text for a choice without a count. */
  count: string
}

function attribute(attributes: string, name: string): string {
  return decode(new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1] ?? "")
}

/** The choices of the HTML with the role, in the order of the HTML. A count is the element after a checkbox. */
function choicesWithRole(html: string, role: "checkbox" | "radio"): RenderedChoice[] {
  return [...html.matchAll(new RegExp(`<a\\b([^>]*role="${role}"[^>]*)>(.*?)</a>(?:<span[^>]*>([^<]*)</span>)?`, "gs"))].map(([, attributes = "", content = "", count = ""]) => ({
    text: textOf(content),
    href: attribute(attributes, "href"),
    checked: attribute(attributes, "aria-checked") === "true",
    count: role === "checkbox" ? count : "",
  }))
}

/** The checkboxes of the HTML, each with the count next to the checkbox. */
export function checkboxesIn(html: string): RenderedChoice[] {
  return choicesWithRole(html, "checkbox")
}

/** The choices of the HTML of which a person selects exactly one. */
export function radiosIn(html: string): RenderedChoice[] {
  return choicesWithRole(html, "radio")
}

/** The HTML of the group with the heading, for example the condition of one field. The test fails if the HTML does not have exactly one such group. */
export function groupOf(html: string, heading: string): string {
  const found = html.split(/(?=<div role="group")/).filter((part) => textOf(/^<div role="group"[^>]*><div[^>]*><h3[^>]*>(.*?)<\/h3>/s.exec(part)?.[1] ?? "\u0000") === heading)
  if (found.length !== 1) throw new Error(`The HTML has ${found.length} groups with the heading ${JSON.stringify(heading)}.`)
  return found[0] ?? ""
}

export interface RenderedCheckButton {
  /** The name of the checkbox for a reader who does not see the page. */
  name: string
  /** The text of the checkbox, or the empty text for a checkbox without a text. */
  text: string
  state: "on" | "off" | "mixed"
}

/** The checkboxes of the HTML that are buttons, in the order of the HTML. */
export function checkButtonsIn(html: string): RenderedCheckButton[] {
  return [...html.matchAll(/<button\b([^>]*role="checkbox"[^>]*)>(.*?)<\/button>/gs)].map(([, attributes = "", content = ""]) => {
    const checked = attribute(attributes, "aria-checked")
    return { name: attribute(attributes, "aria-label"), text: textOf(content), state: checked === "mixed" ? "mixed" : checked === "true" ? "on" : "off" }
  })
}

export interface RenderedToggle {
  /** The name of the button for a reader who does not see the page, or the text of a button without such a name. */
  text: string
  open: boolean
}

/** The buttons of the HTML that open and close a part, in the order of the HTML. */
export function togglesIn(html: string): RenderedToggle[] {
  return [...html.matchAll(/<button\b([^>]*aria-expanded="[^"]*"[^>]*)>(.*?)<\/button>/gs)].map(([, attributes = "", content = ""]) => ({
    text: attributes.includes("aria-label=") ? attribute(attributes, "aria-label") : textOf(content),
    open: attribute(attributes, "aria-expanded") === "true",
  }))
}
