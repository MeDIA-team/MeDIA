import { useId, type ReactNode } from "react"

/**
 * A pane next to the table of a view: the title, and the sections of the pane.
 *
 * A pane is not higher than the place of the view in the window. A longer pane scrolls
 * under its title, so that the table and the other pane stay in their places.
 */
export function Pane({ title, children }: { title: string, children: ReactNode }) {
  const id = useId()
  return (
    <aside aria-labelledby={id} className="max-h-full overflow-y-auto rounded-lg border border-gray-200 bg-white [scrollbar-width:thin]">
      <h2 id={id} className="sticky top-0 z-10 border-b border-gray-100 bg-white px-3 py-2 text-xs font-semibold tracking-wider text-gray-500 uppercase">{title}</h2>
      {children}
    </aside>
  )
}

/**
 * One section of a pane: the name of the section, and the choices or the inputs.
 *
 * @param note A short text at the end of the line of the name, for example a count.
 * @param marked Whether the section has the light color of the view, for a section that a person must not miss.
 */
export function PaneSection({ label, note, marked = false, children }: { label: string, note?: string, marked?: boolean, children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className={`border-b border-gray-100 px-3 pt-2 pb-2.5 last:border-b-0 ${marked ? "bg-view-tint" : ""}`}>
      <div className="mb-1 flex items-baseline gap-2">
        <h3 id={id} className="min-w-0 flex-1 font-semibold">{label}</h3>
        {note !== undefined && <span className="flex-none text-xs text-gray-500 tabular-nums">{note}</span>}
      </div>
      {children}
    </div>
  )
}
