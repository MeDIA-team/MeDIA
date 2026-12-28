import { useEffect } from "react"

/**
 * The attribute that the `html` element has after React hydrates the page.
 *
 * A program that drives a browser waits for the attribute before the program clicks
 * an element. A click before the hydration reaches only the HTML of the server, and
 * the scripts of the page do not handle the click.
 */
export const HYDRATED_ATTRIBUTE = "data-hydrated"

/**
 * Sets `HYDRATED_ATTRIBUTE` after the first render in the browser.
 *
 * An effect runs only in the browser and only after the hydration, so the HTML of the
 * server never has the attribute.
 */
export function useHydratedAttribute(): void {
  useEffect(() => {
    document.documentElement.setAttribute(HYDRATED_ATTRIBUTE, "")
  }, [])
}
