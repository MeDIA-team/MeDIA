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

/** The smallest share that a pie chart draws for a share above 0, and the distance from the whole circle of the largest share that a pie chart draws for a share below 1. */
const SMALLEST_SHARE = 0.03

/**
 * The share that a pie chart draws for a share from 0 to 1.
 *
 * A very small share has a sector that a person does not see, and the chart then looks
 * like the chart of no row. A share close to 1 looks like the chart of every row. The
 * chart draws such a share at a fixed distance from the two ends, so that a person tells
 * "a few" from "none", and "almost all" from "all". The number next to the chart has the
 * exact count.
 */
export function drawnShare(share: number): number {
  if (!(share > 0)) return 0
  if (share >= 1) return 1
  return Math.min(Math.max(share, SMALLEST_SHARE), 1 - SMALLEST_SHARE)
}

/** A small pie chart of the matching rows among all rows. */
function Pie({ matching, all }: { matching: number, all: number }) {
  const share = drawnShare(all === 0 ? 0 : matching / all)
  const sector = sectorPath(share)
  return (
    <svg viewBox="0 0 34 34" className="size-[34px] flex-none" aria-hidden="true">
      <circle cx={CENTER} cy={CENTER} r={RADIUS} className={share >= 1 ? "fill-view stroke-view" : "fill-white stroke-view"} strokeWidth="1" />
      {sector !== null && <path d={sector} className="fill-view" />}
    </svg>
  )
}

/** @param own Whether the rows of the view are the rows of the count. The number then has the color of the view. */
function Count({ matching, all, unit, own }: { matching: number, all: number, unit: string, own: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Pie matching={matching} all={all} />
      {/* The number of matching rows is a line of its own, so that two counts fit next to each other in a pane. */}
      <p className="flex flex-col">
        <b className={`text-fs-title font-semibold tabular-nums ${own ? "text-view" : ""}`}>{formatCount(matching)}</b>
        {" "}
        <span className="text-fs-tiny whitespace-nowrap text-gray-500 tabular-nums">{`/ ${formatCount(all)} ${unit}`}</span>
      </p>
    </div>
  )
}

/** The sentence with the counts of a result, for a reader who does not see the page. */
export function countsSentence(counts: Counts): string {
  return `${formatCount(counts.patients)} of ${formatCount(counts.allPatients)} patients and ${formatCount(counts.samples)} of ${formatCount(counts.allSamples)} samples match the conditions.`
}

/**
 * The number of matching patients and the number of matching samples, among all patients
 * and all samples.
 *
 * The patients are first in both views. A person moves between the two views with the
 * same conditions, and a number that changes its place looks like a number that changed.
 * The number of the rows of the view has the color of the view.
 *
 * A reader who does not see the page hears the counts after each change of the result,
 * as one sentence. The sentence is in the page from the start, because a reader may not
 * hear a status that enters the page together with its text.
 */
export function CountsSummary({ view, counts }: { view: View, counts: Counts }) {
  return (
    <div className={`relative flex flex-wrap items-center gap-x-4 gap-y-2 ${STALE}`}>
      <Count matching={counts.patients} all={counts.allPatients} unit="patients" own={view === "patients"} />
      <Count matching={counts.samples} all={counts.allSamples} unit="samples" own={view === "samples"} />
      <p role="status" className="sr-only">{countsSentence(counts)}</p>
    </div>
  )
}
