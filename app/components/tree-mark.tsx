import { Icon } from "./icon"

/**
 * The mark of an item of a tree that a person opens and closes: an arrow that points to
 * the right for a closed item, and down for an open item.
 */
export function TreeMark({ open }: { open: boolean }) {
  return <Icon name="chevron-right" className={`text-gray-400 transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
}
