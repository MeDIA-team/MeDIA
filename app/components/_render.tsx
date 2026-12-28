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
