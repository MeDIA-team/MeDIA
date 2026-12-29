import { useId, type ReactNode } from "react"

/** A pane next to the table of a view: the title, and the sections of the pane. */
export function Pane({ title, children }: { title: string, children: ReactNode }) {
  const id = useId()
  return (
    <aside aria-labelledby={id} className="rounded-lg border border-gray-200 bg-white">
      <h2 id={id} className="border-b border-gray-100 px-3 py-2 text-xs font-semibold tracking-wider text-gray-500 uppercase">{title}</h2>
      {children}
    </aside>
  )
}

/** One section of a pane: the name of the section, and the choices or the inputs. */
export function PaneSection({ label, children }: { label: string, children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className="border-b border-gray-100 px-3 pt-2 pb-2.5 last:border-b-0">
      <h3 id={id} className="mb-1 font-semibold">{label}</h3>
      {children}
    </div>
  )
}
