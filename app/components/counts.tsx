import type { View } from "~/search/conditions"
import type { Counts } from "~/search/counts.server"

import { STALE } from "./stale"

/** A number in the form that the views show, for example `2,168`. */
export function formatCount(count: number): string {
  return count.toLocaleString("en-US")
}

const RADIUS = 15
const CENTER = 17

/**
 * The outline of the part of a circle from the top, clockwise, for a share from 0 to 1.
 * The outline is `null` for the share 0, and for the share 1, which is the whole circle.
 */
export function sectorPath(share: number): string | null {
  if (!(share > 0) || share >= 1) return null
  const angle = share * 2 * Math.PI
  const x = CENTER + RADIUS * Math.sin(angle)
  const y = CENTER - RADIUS * Math.cos(angle)
  return `M ${CENTER} ${CENTER} L ${CENTER} ${CENTER - RADIUS} A ${RADIUS} ${RADIUS} 0 ${share > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`
}

/** A small pie chart of the matching rows among all rows. */
function Pie({ matching, all }: { matching: number, all: number }) {
  const share = all === 0 ? 0 : matching / all
  const sector = sectorPath(share)
  return (
    <svg viewBox="0 0 34 34" className="size-[34px] flex-none" aria-hidden="true">
      <circle cx={CENTER} cy={CENTER} r={RADIUS} className={share >= 1 ? "fill-view stroke-view" : "fill-white stroke-view"} strokeWidth="1" />
      {sector !== null && <path d={sector} className="fill-view" />}
    </svg>
  )
}

function Count({ matching, all, unit }: { matching: number, all: number, unit: string }) {
  return (
    <div className="flex items-center gap-2">
      <Pie matching={matching} all={all} />
      {/* The number of matching rows is a line of its own, so that two counts fit next to each other in a pane. */}
      <p className="flex flex-col">
        <b className="text-fs-title font-semibold tabular-nums">{formatCount(matching)}</b>
        {" "}
        <span className="text-fs-tiny whitespace-nowrap text-gray-500 tabular-nums">{`/ ${formatCount(all)} ${unit}`}</span>
      </p>
    </div>
  )
}

/**
 * The number of matching patients and the number of matching samples, among all patients
 * and all samples. The rows of the view are first.
 */
export function CountsSummary({ view, counts }: { view: View, counts: Counts }) {
  const patients = <Count key="patients" matching={counts.patients} all={counts.allPatients} unit="patients" />
  const samples = <Count key="samples" matching={counts.samples} all={counts.allSamples} unit="samples" />
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${STALE}`}>
      {view === "patients" ? [patients, samples] : [samples, patients]}
    </div>
  )
}
