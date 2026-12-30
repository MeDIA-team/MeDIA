import { useId, useRef, type ReactNode } from "react"

import { Icon, type IconName } from "./icon"
import { useKeptFocus } from "./use-kept-focus"
import { SHADE, useScrollReach } from "./use-scroll-reach"

/**
 * A pane next to the table of a view: the title, and the sections of the pane.
 *
 * The title has a bar and an icon in the color of the view, so that a person tells the
 * title from the names of the sections below, which are also bold.
 *
 * A pane is not higher than the place of the view in the window. A longer pane scrolls
 * under its title, so that the table and the other pane stay in their places. While a
 * section is out of sight above or below, the pane has a shadow at that edge.
 *
 * After a press removes the control with the focus, for example the chip of a condition,
 * the focus moves to the first control with the attribute `data-keeps-focus`, or to the
 * title of the pane.
 *
 * @param id The id of the pane, for a control that moves the focus to the pane.
 * @param top A part below the title that stays in sight while the sections scroll.
 * @param count A number next to the title in a filled circle, for example the number of conditions. The pane shows no circle for 0.
 * @param countName What the number counts, for a reader who does not see the page.
 * @param note A short text at the end of the line of the title.
 */
export function Pane({ id: paneId, title, icon, count = 0, countName = "", note, top, children }: { id?: string, title: string, icon: IconName, count?: number, countName?: string, note?: string, top?: ReactNode, children: ReactNode }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const { reach, measure } = useScrollReach(box)
  const pane = useKeptFocus<HTMLElement>((part) => part.querySelector<HTMLElement>("[data-keeps-focus]") ?? part.querySelector<HTMLElement>("h2"))
  return (
    <aside ref={pane} id={paneId} tabIndex={-1} aria-labelledby={id} className="relative flex max-h-full flex-col overflow-hidden rounded-lg border border-gray-200 bg-white focus-visible:-outline-offset-2">
      <div className="flex h-10 flex-none items-center gap-2 border-b border-gray-200 pr-3">
        {/* The bar is at the edge of the pane, and the title starts at the left edge of the sections. */}
        <h2 id={id} tabIndex={-1} className="flex items-center gap-1.5 border-l-4 border-view pl-2 font-bold text-view focus-visible:-outline-offset-2">
          <Icon name={icon} />
          {title}
        </h2>
        {count > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-view px-1.5 text-fs-micro font-semibold text-white tabular-nums">
            {count}
            <span className="sr-only">{` ${countName}`}</span>
          </span>
        )}
        {note !== undefined && <span className="ml-auto text-fs-tiny text-gray-500 tabular-nums">{note}</span>}
      </div>
      {top}
      <div className="relative flex min-h-0 flex-auto flex-col">
        <div ref={box} onScroll={measure} data-pane-scroller className="min-h-0 flex-auto overflow-y-auto [scrollbar-width:thin]">
          {/* One element has every section, so that the pane measures again after the height of a section changes. */}
          <div>{children}</div>
        </div>
        {reach.up && <div data-shade="top" className={`${SHADE.top} inset-x-0 top-0`} />}
        {reach.down && <div data-shade="bottom" className={`${SHADE.bottom} inset-x-0 bottom-0`} />}
      </div>
    </aside>
  )
}

/**
 * One section of a pane: the name of the section, and the choices or the inputs.
 *
 * @param note A short text at the end of the line of the name, for example a count.
 * @param action Controls at the end of the line of the name, for example the buttons that open and close every item of a tree.
 * @param marked Whether the section has the light color of the view, for a section that a person must not miss.
 * @param hidden Whether the section is out of the pane for now. The items of the section keep their state.
 */
export function PaneSection({ label, note, action, marked = false, hidden = false, children }: { label: string, note?: string, action?: ReactNode, marked?: boolean, hidden?: boolean, children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} hidden={hidden} className={`border-b border-gray-100 px-3 pt-2 pb-2.5 last:border-b-0 ${marked ? "bg-view-tint" : ""}`}>
      <div className="mb-1 flex items-center gap-2">
        <h3 id={id} className="min-w-0 flex-1 font-semibold">{label}</h3>
        {note !== undefined && <span className="flex-none text-fs-tiny text-gray-500 tabular-nums">{note}</span>}
        {action}
      </div>
      {children}
    </div>
  )
}
