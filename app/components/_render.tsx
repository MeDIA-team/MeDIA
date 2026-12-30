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

/** The HTML without the parts that only keep the place of controls that no person sees (`SelectionBar`). */
export function seenIn(html: string): string {
  return html.replace(/<div data-kept-place="true"[^>]*>.*?<\/div>/gs, "")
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
  // A group with a heading has the id of the heading, and a group in such a group has a name of its own.
  const found = html.split(/(?=<div role="group" aria-labelledby=)/).filter((part) => textOf(/^<div role="group"[^>]*><div[^>]*><h3[^>]*>(.*?)<\/h3>/s.exec(part)?.[1] ?? "\u0000") === heading)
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

export interface RenderedButton {
  /** The text of the button, or the name of a button without a text for a reader who does not see the page. */
  text: string
  /** Whether a person can press the button. */
  enabled: boolean
  /** The names of the icons of the button, in the order of the HTML. */
  icons: string[]
}

/** The names of the icons of the HTML, in the order of the HTML. */
export function iconsIn(html: string): string[] {
  return [...html.matchAll(/<svg\b[^>]*\bdata-icon="([^"]*)"/g)].map(([, name = ""]) => name)
}

/** The buttons of the HTML, in the order of the HTML. The word `disabled` is also a part of a class name, so the function reads the attribute. */
export function buttonsIn(html: string): RenderedButton[] {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(([, attributes = "", content = ""]) => ({
    text: textOf(content) === "" ? attribute(attributes, "aria-label") : textOf(content),
    enabled: !attributes.includes(" disabled=\"\""),
    icons: iconsIn(content),
  }))
}

/** The text of the reason of the button that a person cannot press, or `null` for HTML without such a reason. */
export function reasonIn(html: string): string | null {
  const found = /<span\b[^>]*role="tooltip"[^>]*>(.*?)<\/span>/s.exec(html)
  return found === null ? null : textOf(found[1] ?? "")
}

/** The HTML of the line of the name of a group with a heading: the heading, and the controls at the end of the line. */
export function headingLineOf(group: string): string {
  return /^<div role="group"[^>]*><div[^>]*>(.*?)<\/div>/s.exec(group)?.[1] ?? ""
}

/** The value of an attribute of the first element with the tag, or `undefined` for an element without the attribute. */
export function attributeOf(html: string, tag: string, name: string): string | undefined {
  const attributes = new RegExp(`<${tag}\\b([^>]*)>`).exec(html)?.[1] ?? ""
  const value = new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1]
  return value === undefined ? undefined : decode(value)
}

/** The text content of the chips of the conditions, in the order of the HTML: the name of the field, and the values. */
export function chipTextsIn(html: string): string[] {
  const list = /<ul aria-label="Applied conditions"[^>]*>(.*?)<\/ul>/s.exec(html)?.[1] ?? ""
  const part = (content: string, name: string): string => decode((new RegExp(`<span data-chip="${name}"[^>]*>(.*?)</span>(?=<svg|<span class="flex)`, "s").exec(content)?.[1] ?? "").replace(/<[^>]+>/g, ""))
  return [...list.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, content = ""]) => `${part(content, "field")}: ${part(content, "value")}`)
}
