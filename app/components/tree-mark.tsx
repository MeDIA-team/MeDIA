/**
 * The mark of an item of a tree that a person opens and closes: a triangle that points
 * to the right for a closed item, and down for an open item.
 *
 * The mark is a drawing and not a character, because some fonts draw the character of a
 * triangle as a colored picture.
 */
export function TreeMark({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2.5 flex-none fill-gray-400 ${open ? "rotate-90" : ""}`}>
      <path d="M2.5 1 8.5 5 2.5 9Z" />
    </svg>
  )
}
