import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react"
import { Link, useNavigate } from "react-router"

import type { Config, DataTypeNode, Field } from "~/data-files/config"
import type { View } from "~/search/conditions"
import type { Counts } from "~/search/counts.server"
import { DATE_PERIODS, isWholeDay, monthsBefore } from "~/search/periods"
import { byCodePoints, hrefOf, parseLimit, valuesHref, withDataType, withMode, withRange, withSelectedPatients, withValue, withoutConditions, type UrlState } from "~/search/state"
import { SELECTED_KEY, parseSelected } from "~/search/stored-selection"
import { requestValues } from "~/search/view-request"
import type { FieldCounts, ValueCounts, ValuesData } from "~/search/view.server"

import { ButtonLink, MoreButton, segmentClass } from "./button"
import { CheckLink } from "./check-link"
import { FIRST_LINE } from "./check-mark"
import { ConditionChips, chipsOf, hrefWithout } from "./condition-chips"
import { CountsSummary, formatCount } from "./counts"
import { FindInput, INPUT, INPUT_LINE } from "./find-input"
import { pressWithSpace } from "./keys"
import { MODE_NAMES, NO_VALUE, UNITS, fieldLabel, labelOf, valueText } from "./labels"
import { Pane, PaneSection } from "./pane"
import { Problem } from "./problem"
import { STALE } from "./stale"
import { TreeMark } from "./tree-mark"
import { TreeItems, useTreeButtons, useTreeOpen } from "./tree-open"
import { useStoredText } from "./use-stored-text"

/** The number of values that a field lists before a person opens the other values. */
export const FIRST_VALUES = 6

/** The time without a change of the text after which the pane asks for the values that contain the text, in milliseconds. */
const SEARCH_DELAY = 200

/** The time without a change of a date after which the pane searches with the date, in milliseconds. */
const DATE_DELAY = 500

interface Shown {
  view: View
  config: Config
  /** The state that the links of the pane start from. */
  state: UrlState
}

/**
 * One choice of a condition: the checkbox with the text, and the count of the choice.
 *
 * The count has the same gray for every number, also for 0, because a person reads a 0
 * as much as another number. The title of the count tells what the count counts: the
 * Patients view counts patients, and the Samples view counts samples.
 *
 * @param count `null` while the pane does not know the count.
 * @param view The view, which decides what the count counts.
 */
function Choice({ to, checked, text, count, view }: { to: string, checked: boolean, text: string, count: number | null, view: View }) {
  return (
    <li className="flex items-start gap-2">
      <CheckLink to={to} checked={checked} muted={count === 0}>{text}</CheckLink>
      {count !== null && <span title={`${formatCount(count)} ${UNITS[view][count === 1 ? 0 : 1]}`} className={`mt-px flex-none text-fs-tiny leading-5 text-gray-500 tabular-nums ${STALE}`}>{formatCount(count)}</span>}
    </li>
  )
}

function hasSelected(node: DataTypeNode, selected: ReadonlySet<string>): boolean {
  return node.child === undefined ? selected.has(node.id) : node.child.some((child) => hasSelected(child, selected))
}

/**
 * A group of data types, which a person opens and closes.
 *
 * A group is closed at first, so that the tree of a config file with many data types is
 * short. A group with a selected data type is open, so that a condition is in sight. The
 * group stays open after its last selected data type leaves the condition, because a
 * person often selects another data type of the same group next.
 */
function DataTypeGroup({ label, selectedInside, children }: { label: string, selectedInside: boolean, children: ReactNode }) {
  const [open, setOpen] = useTreeOpen(selectedInside)
  const [before, setBefore] = useState(selectedInside)
  if (before !== selectedInside) {
    setBefore(selectedInside)
    if (selectedInside) setOpen(true)
  }
  return (
    <li>
      <details
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open)
        }}
      >
        <summary className="-mx-1 flex cursor-pointer list-none items-start gap-1.5 rounded-sm px-1 py-px transition-colors duration-150 hover:bg-view-tint active:bg-view-line [&::-webkit-details-marker]:hidden">
          <span className={`${FIRST_LINE} w-4 justify-center`}><TreeMark open={open} /></span>
          <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        </summary>
        <ul className="pl-5.5">{children}</ul>
      </details>
    </li>
  )
}

function DataTypeItems({ view, config, state, nodes, counts }: Shown & { nodes: readonly DataTypeNode[], counts: ReadonlyMap<string, number> }) {
  const selected = new Set(state.dataTypes.ids)
  return nodes.map((node) => (node.child === undefined
    ? (
        <Choice
          key={node.id}
          to={hrefOf(view, withDataType(config, state, node.id, !selected.has(node.id)))}
          checked={selected.has(node.id)}
          text={labelOf(node, node.id)}
          count={counts.get(node.id) ?? null}
          view={view}
        />
      )
    : (
        <DataTypeGroup key={node.id} label={labelOf(node, node.id)} selectedInside={hasSelected(node, selected)}>
          <DataTypeItems view={view} config={config} state={state} nodes={node.child} counts={counts} />
        </DataTypeGroup>
      )))
}

/**
 * Moves the choice of a set of radio buttons with the arrow keys, as radio buttons of a
 * browser do. Each radio button is a link, so the move is a press on the next link. With
 * another key, for example Alt, an arrow key is a key of the browser.
 */
function moveWithArrows(event: KeyboardEvent<HTMLElement>): void {
  const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0
  if (step === 0 || event.altKey || event.ctrlKey || event.metaKey) return
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")]
  const at = radios.findIndex((radio) => radio === document.activeElement)
  if (at < 0) return
  event.preventDefault()
  const next = radios[(at + step + radios.length) % radios.length]
  next?.focus()
  next?.click()
}

/**
 * The condition on data types: the three modes, and the tree of the data types of the
 * config file. A tree with a group has the buttons that open and close every group, in
 * the line of the name of the condition.
 *
 * Below the modes, the pane tells the mode of the condition in one short sentence. The
 * names of the modes alone do not tell what a mode counts, and a title needs the pointer.
 *
 * The modes are one stop of the Tab key, and the arrow keys move between them, as in a
 * set of radio buttons of a browser.
 */
function DataTypes({ view, config, state, counts }: Shown & { counts: ValueCounts["dataTypes"] }) {
  const label = fieldLabel(config, "dataType")
  const tree = useTreeButtons(label)
  const hintId = useId()
  const hasGroup = config.selector.dataType.some((node) => node.child !== undefined)
  return (
    <PaneSection label={label} action={hasGroup ? tree.buttons : undefined}>
      <div role="radiogroup" aria-label="How the condition combines the selected data types" aria-describedby={hintId} onKeyDown={moveWithArrows} className="mt-0.5 mb-1 flex">
        {MODE_NAMES.map(({ mode, name, meaning }) => (
          <Link
            key={mode}
            to={hrefOf(view, withMode(state, mode))}
            role="radio"
            aria-checked={mode === state.dataTypes.mode}
            tabIndex={mode === state.dataTypes.mode ? 0 : -1}
            title={meaning}
            onKeyDown={pressWithSpace}
            className={segmentClass(mode === state.dataTypes.mode)}
          >
            {name}
          </Link>
        ))}
      </div>
      <p id={hintId} className="mb-1.5 text-fs-tiny text-gray-500">{MODE_NAMES.find((item) => item.mode === state.dataTypes.mode)?.hint}</p>
      <ul>
        <TreeItems command={tree.command}>
          <DataTypeItems view={view} config={config} state={state} nodes={config.selector.dataType} counts={new Map(counts.map((item) => [item.id, item.count]))} />
        </TreeItems>
      </ul>
    </PaneSection>
  )
}

interface Item {
  value: string
  count: number | null
}

interface Values extends Shown {
  field: Field
  counts: FieldCounts
  /** The values of the condition of the field in the state. */
  chosen: ReadonlySet<string>
  /** The choice "no value", or `null` for a field without the choice. */
  noValue: ReactNode
}

function choiceOf({ view, config, state, field, chosen }: Values, item: Item): ReactNode {
  const checked = chosen.has(item.value)
  return <Choice key={item.value} to={hrefOf(view, withValue(config, state, field.id, item.value, !checked))} checked={checked} text={valueText(item.value)} count={item.count} view={view} />
}

/**
 * The values of a field with a few values: the first values, and the other values after a
 * person opens them. A value of the condition is always in sight.
 */
function ListedValues(props: Values & { values: readonly Item[] }) {
  const { values, counts, chosen, noValue } = props
  const [open, setOpen] = useState(false)
  // A URL can have a value that no sample has. A person needs the value in the list to remove the value.
  const listed = new Set(values.map((item) => item.value))
  const known = new Map(counts.selected.map((item) => [item.value, item.count]))
  const items = [...values, ...[...chosen].filter((value) => !listed.has(value)).map((value): Item => ({ value, count: known.get(value) ?? null }))]
    .sort((a, b) => byCodePoints(a.value, b.value))
  const first = items.filter((item, index) => index < FIRST_VALUES || chosen.has(item.value))
  const more = items.length - first.length
  return (
    <>
      <ul>
        {(open ? items : first).map((item) => choiceOf(props, item))}
        {noValue}
      </ul>
      {more > 0 && (
        <MoreButton
          open={open}
          more={more}
          className="mt-0.5"
          onPress={() => {
            setOpen(!open)
          }}
        />
      )}
    </>
  )
}

/**
 * The values of a field with more values than a view lists: the values of the condition,
 * and the values that contain the text of the input. The web server finds the values,
 * because the browser does not have every value of such a field.
 */
function SearchedValues(props: Values) {
  const { view, config, state, field, counts, chosen, noValue } = props
  const navigate = useNavigate()
  const label = labelOf(field, field.id)
  const [typed, setTyped] = useState("")
  const text = typed.trim()
  // The answer to the last request that ended, with the address of the request. The answer is `null` for a request that failed.
  const [last, setLast] = useState<{ href: string, data: ValuesData | null } | null>(null)
  // Whether a person pressed the Enter key while the pane had no answer for the text.
  const enterWaits = useRef(false)
  // The counts depend on the conditions, so the address changes with the conditions, and the pane asks again.
  const href = valuesHref(view, state, field.id, text)
  // The counts also depend on the selected patients while the condition on the selected patients is active.
  const patientsText = useStoredText(SELECTED_KEY.patients)
  const sentPatients = view === "samples" && state.selectedPatients ? patientsText : null
  useEffect(() => {
    if (text === "") return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      requestValues(href, { selectedPatients: parseSelected(sentPatients) }, controller.signal).then((data) => {
        setLast({ href, data })
      }, () => {
        // The pane ends a request before the next request, and such a request is not a request that failed.
        if (!controller.signal.aborted) setLast({ href, data: null })
      })
    }, SEARCH_DELAY)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text, href, sentPatients])

  // An answer for another text is not the answer for the text of the input. An answer for the same text and other conditions stays until the next answer, so that the values do not leave the pane for a moment.
  const data = last?.data ?? null
  const answer = text !== "" && data?.status === "ready" && data.field === field.id && data.text === text ? data.values : null
  // A request without values tells nothing about the next request, which has another address.
  const failed = text !== "" && last?.href === href && data?.status !== "ready"
  // The Enter key chooses the only value of the list, so that a person who enters a whole id does not need the pointer.
  const chooseOnly = (): void => {
    const only = answer?.values.length === 1 ? answer.values[0] : undefined
    if (only !== undefined && !chosen.has(only.value)) void navigate(hrefOf(view, withValue(config, state, field.id, only.value, true)))
  }
  // A person can press the key right after the last character. The key then holds for the answer to the text.
  useEffect(() => {
    if (!enterWaits.current || (answer === null && !failed)) return
    enterWaits.current = false
    chooseOnly()
  })
  const found = new Set(answer?.values.map((item) => item.value))
  const known = new Map(counts.selected.map((item) => [item.value, item.count]))
  // The values of a condition are in ascending order in a state.
  const others = [...chosen].filter((value) => !found.has(value))
  // The text below the input tells the state of the list before the list, because a list of many values hides a text after the list.
  const note = text === ""
    ? ""
    : answer === null
      ? (failed ? "The web server did not return the values. Reload the page." : "Searching…")
      : answer.total === 0
        ? `No value contains "${text}".`
        : answer.total > answer.values.length
          ? `The list shows the first ${formatCount(answer.values.length)} of ${formatCount(answer.total)} values. Enter more text to find a value.`
          : ""
  return (
    <>
      <div className="mb-1">
        <FindInput
          label={`Find a value of ${label}`}
          placeholder="Find a value…"
          value={typed}
          onChange={(next) => {
            enterWaits.current = false
            setTyped(next)
          }}
          onEnter={() => {
            if (answer === null) enterWaits.current = text !== ""
            else chooseOnly()
          }}
        />
      </div>
      {/* The text is in the page also while it is empty, because a reader may not hear a status that enters the page together with its text. */}
      <p className="mb-1 text-fs-tiny text-gray-500 empty:mb-0" role="status">{note}</p>
      {(others.length > 0 || noValue !== null) && (
        <ul>
          {others.map((value) => choiceOf(props, { value, count: known.get(value) ?? null }))}
          {noValue}
        </ul>
      )}
      {answer !== null && answer.values.length > 0 && (
        <ul aria-label={`Values of ${label} that contain the text`} className={others.length > 0 || noValue !== null ? "mt-1 border-t border-gray-100 pt-1" : ""}>
          {answer.values.map((item) => choiceOf(props, item))}
        </ul>
      )}
    </>
  )
}

/** The condition of a `string` field: one choice for each value, and the choice "no value". */
function ValueField({ view, config, state, field, counts }: Shown & { field: Field, counts: FieldCounts }) {
  const condition = state.values.find((one) => one.field === field.id)
  const noValueChosen = condition?.noValue ?? false
  // "No value" of a field that has a value in every sample matches no sample, so the pane does not offer the choice.
  const noValue = counts.noValue !== null || noValueChosen
    ? <Choice to={hrefOf(view, withValue(config, state, field.id, null, !noValueChosen))} checked={noValueChosen} text={NO_VALUE} count={counts.noValue} view={view} />
    : null
  const props: Values = { view, config, state, field, counts, chosen: new Set(condition?.values ?? []), noValue }
  return (
    <PaneSection label={labelOf(field, field.id)}>
      {counts.values === null ? <SearchedValues {...props} /> : <ListedValues {...props} values={counts.values} />}
    </PaneSection>
  )
}

/** The text of a limit of a state in an input. */
function limitText(limit: number | string | null | undefined): string {
  return limit === null || limit === undefined ? "" : String(limit)
}

/**
 * The periods of a `date` field: one link for no range, and one link for each period
 * that ends today. The link of a period sets the lower limit to the first day of the
 * period, and removes the upper limit. A link has the look of the selected choice while
 * the range of the state is the range of the link.
 *
 * @param today The date of today in the time zone of the browser.
 */
function Periods({ view, config, state, field, today }: Shown & { field: Field, today: string }) {
  const label = labelOf(field, field.id)
  const range = state.ranges.find((one) => one.field === field.id)
  const link = (name: string, from: string | null, selected: boolean): ReactNode => (
    <Link key={name} to={hrefOf(view, withRange(config, state, field.id, from, null))} aria-current={selected ? "true" : undefined} onKeyDown={pressWithSpace} className={segmentClass(selected)}>{name}</Link>
  )
  return (
    <div role="group" aria-label={`${label}: period until today`} className="mb-1.5 flex">
      {link("All", null, range === undefined)}
      {DATE_PERIODS.map((period) => {
        const from = monthsBefore(today, period.months)
        return link(period.name, from, range?.min === from && range.max === null)
      })}
    </div>
  )
}

/** Whether an input has digits that are not a value of the input, for example February 31. The input then gives the empty text. */
function hasBadInput(input: RefObject<HTMLInputElement | null>): boolean {
  return input.current?.validity.badInput ?? false
}

/** Whether a lower limit is after an upper limit. The dates of a state have the order of their texts. */
function isReversed(min: number | string | null | undefined, max: number | string | null | undefined): boolean {
  return min !== null && min !== undefined && max !== null && max !== undefined && min > max
}

/** Removes the digits that are not a value from an input. A new empty text of React does not remove the digits, because the input already gives the empty text. */
function removeBadInput(input: RefObject<HTMLInputElement | null>): void {
  if (input.current !== null && hasBadInput(input)) input.current.value = ""
}

/**
 * The condition of an `integer` field or a `date` field: the two limits of a range.
 *
 * The pane searches after the Enter key and after the focus leaves an input, and not
 * after each key. The digits of a limit are other limits: for the lower limit 20, a
 * search after each key would first search for the lower limit 2.
 *
 * A `date` field also searches a short time after the two inputs have whole days, because
 * a person who chooses a day in the calendar of the browser presses no key. A `date`
 * field also has the periods that end today.
 *
 * Digits that are not a value, for example February 31 or a part of a date, are not an
 * empty limit. The pane does not search with such an input.
 *
 * A lower limit after the upper limit matches no sample. The pane does not search with
 * such a range, and tells the reason, because a result without rows does not tell a
 * person which input is wrong. During a press, the message does not change.
 *
 * After a limit of the state changes, the input of the limit has the new limit. The other
 * input keeps its text, because a person can enter the other limit while the page shows
 * the search for the first limit. The other input does not keep its text if the pane told
 * a wrong order: the pane did not search with the text, and the text alone would become a
 * condition after a person removes the range.
 */
function RangeField({ view, config, state, field, today }: Shown & { field: Field, today: string }) {
  const label = labelOf(field, field.id)
  const range = state.ranges.find((one) => one.field === field.id)
  const min = limitText(range?.min)
  const max = limitText(range?.max)
  const [texts, setTexts] = useState({ min, max })
  const [before, setBefore] = useState({ min, max })
  const [invalid, setInvalid] = useState({ min: false, max: false })
  // Whether each input has digits that are not a value. The pane keeps this in its state, so that the wait of a date starts again after the digits change.
  const [unreadable, setUnreadable] = useState({ min: false, max: false })
  // Whether the last search found the lower limit after the upper limit.
  const [reversed, setReversed] = useState(false)
  const problemId = useId()
  const minInput = useRef<HTMLInputElement>(null)
  const maxInput = useRef<HTMLInputElement>(null)
  const inputs = { min: minInput, max: maxInput }

  const limitsOf = (bad: { min: boolean, max: boolean }) => ({
    min: bad.min ? undefined : parseLimit(field.type, texts.min.trim()),
    max: bad.max ? undefined : parseLimit(field.type, texts.max.trim()),
  })
  const current = limitsOf(unreadable)
  // A person who chooses a day in the calendar of the browser presses no key, so the pane tells a wrong order of two whole days at once, and not only after a search.
  const wrongOrder = reversed || (field.type === "date" && isWholeDay(texts.min) && isWholeDay(texts.max) && isReversed(current.min, current.max))
  // The range of the state changed, for example after a person removed the condition at the top of the pane.
  if (before.min !== min || before.max !== max) {
    const kept = { min: before.min === min && !wrongOrder, max: before.max === max && !wrongOrder }
    setBefore({ min, max })
    setTexts({ min: kept.min ? texts.min : min, max: kept.max ? texts.max : max })
    setInvalid({ min: kept.min && invalid.min, max: kept.max && invalid.max })
    setUnreadable({ min: kept.min && unreadable.min, max: kept.max && unreadable.max })
    setReversed(false)
  }
  useEffect(() => {
    removeBadInput(minInput)
  }, [min])
  useEffect(() => {
    removeBadInput(maxInput)
  }, [max])
  const navigate = useNavigate()

  // The address of the view with the limits, or `null` for a limit that is not a limit, for a lower limit after the upper limit, and for the limits of the state.
  const addressOf = (limits: ReturnType<typeof limitsOf>): string | null => (limits.min === undefined || limits.max === undefined || isReversed(limits.min, limits.max) || (limitText(limits.min) === min && limitText(limits.max) === max)
    ? null
    : hrefOf(view, withRange(config, state, field.id, limits.min, limits.max)))
  const entered = addressOf(current)

  const search = (): void => {
    const bad = { min: hasBadInput(inputs.min), max: hasBadInput(inputs.max) }
    const limits = limitsOf(bad)
    setUnreadable(bad)
    setInvalid({ min: limits.min === undefined, max: limits.max === undefined })
    setReversed(isReversed(limits.min, limits.max))
    // The focus also leaves an input that a person did not change.
    const address = addressOf(limits)
    if (address !== null) void navigate(address)
  }

  // The change event does not come for a part of a date, because the text stays empty. The key event comes.
  const readBadInput = (side: "min" | "max"): void => {
    const bad = hasBadInput(inputs[side])
    setUnreadable((current) => (current[side] === bad ? current : { ...current, [side]: bad }))
  }

  // The address after a change of a date. The address is `null` while a person enters the digits of a year.
  const waiting = field.type === "date" && isWholeDay(texts.min) && isWholeDay(texts.max) ? entered : null
  useEffect(() => {
    if (waiting === null) return
    const timer = setTimeout(() => {
      void navigate(waiting)
    }, DATE_DELAY)
    return () => {
      clearTimeout(timer)
    }
  }, [waiting, navigate])

  const problem = useHeldDuringPress(invalid.min || invalid.max
    ? (field.type === "integer" ? "Enter a whole number, or leave the box empty." : "Enter a date from 0001-01-01 to 9999-12-31, or leave the box empty.")
    : wrongOrder
      ? (field.type === "integer" ? "The number in \"from\" is larger than the number in \"to\"." : "The date in \"from\" is after the date in \"to\".")
      : null)
  const input = (side: "min" | "max", name: string): ReactNode => {
    const wrong = invalid[side] || wrongOrder
    // An empty date input of a browser shows the names of the parts of a date, in the color of a value. The gray tells a person that the input has no date.
    const empty = field.type === "date" && texts[side] === "" && !unreadable[side]
    return (
      <input
        ref={inputs[side]}
        type={field.type === "date" ? "date" : "text"}
        inputMode={field.type === "integer" ? "numeric" : undefined}
        // A date of the data has a year of four digits.
        min={field.type === "date" ? "0001-01-01" : undefined}
        max={field.type === "date" ? "9999-12-31" : undefined}
        value={texts[side]}
        placeholder={name}
        aria-label={`${label}: ${name}`}
        aria-invalid={wrong ? true : undefined}
        aria-describedby={wrong ? problemId : undefined}
        onChange={(event) => {
          setTexts({ ...texts, [side]: event.target.value })
        }}
        onInput={() => {
          readBadInput(side)
        }}
        onKeyUp={() => {
          readBadInput(side)
        }}
        onBlur={search}
        onKeyDown={(event) => {
          if (event.key === "Enter") search()
        }}
        className={`w-0 min-w-0 flex-1 px-2 tabular-nums [&::-webkit-calendar-picker-indicator]:opacity-60 ${INPUT} ${wrong ? INPUT_LINE.problem : INPUT_LINE.plain} ${empty ? "text-gray-500" : ""}`}
      />
    )
  }
  return (
    <PaneSection label={label}>
      {field.type === "date" && <Periods view={view} config={config} state={state} field={field} today={today} />}
      <div className="flex items-center gap-1.5">
        {input("min", "from")}
        <span aria-hidden="true" className="text-gray-500">–</span>
        {input("max", "to")}
      </div>
      {problem !== null && <Problem id={problemId} className="mt-1.5">{problem}</Problem>}
    </PaneSection>
  )
}

/** The text that tells how many samples of the selected patients the other conditions leave, for example `25 of 40 samples of the selected patients match the other conditions.` */
export function otherConditionsText(matching: number, all: number): string {
  return `${formatCount(matching)} of ${formatCount(all)} ${UNITS.samples[all === 1 ? 0 : 1]} of the selected patients ${matching === 1 ? "matches" : "match"} the other conditions.`
}

/**
 * The condition on the selected patients: only the samples of the selected patients.
 *
 * The number next to the name is the number of selected patients, and not a count of
 * samples as the numbers next to the other choices. The choice also works without a
 * selected patient: no sample then matches, as the condition tells. The pane then tells
 * where a person selects patients.
 *
 * The other conditions stay after a person opens the samples of the selected patients.
 * The table then does not have every sample of these patients, so the pane tells how many
 * of the samples match the other conditions. During a press, this text does not change.
 *
 * @param count The number of selected patients.
 * @param samples The number of matching samples and the number of all samples of the selected patients, or `null` for a state without another condition and for a result without the condition.
 */
function SelectedPatients({ view, state, count, samples }: Pick<Shown, "view" | "state"> & { count: number, samples: { matching: number, all: number } | null }) {
  const active = state.selectedPatients
  const others = useHeldDuringPress(active && count > 0 && samples !== null ? otherConditionsText(samples.matching, samples.all) : null)
  return (
    <PaneSection label="Selected patients" note={formatCount(count)} marked={active}>
      <CheckLink to={hrefOf(view, withSelectedPatients(state, !active))} checked={active} muted={count === 0}>Only the samples of the selected patients</CheckLink>
      {/* The gray choice alone does not tell why no sample matches the choice, and where a person selects patients. */}
      {count === 0 && <p className="mt-0.5 pl-5 text-fs-tiny text-gray-500">No patient is selected. Select patients in the Patients view.</p>}
      {others !== null && <p className={`mt-0.5 pl-5 text-fs-tiny text-gray-500 ${STALE}`}>{others}</p>}
    </PaneSection>
  )
}

/** The longest wait for the click of a touch after the end of the touch, in milliseconds. */
const TAP_CLICK_WAIT = 300

/**
 * The value from before a press while a person presses with the mouse, a finger, or a
 * pen, and the value of now at every other time.
 *
 * A press also moves the focus, and the pane searches after the focus leaves an input of
 * a range. A part above the choices that grows at this time moves the choice away from
 * the pointer, and the click does not reach the choice. A key has no place on the page,
 * so the value changes at once for a key.
 */
function useHeldDuringPress<T>(value: T): T {
  const [held, setHeld] = useState<{ value: T } | null>(null)
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  })
  useEffect(() => {
    let release: ReturnType<typeof setTimeout> | undefined
    const releaseAfter = (wait: number): void => {
      clearTimeout(release)
      release = setTimeout(() => {
        setHeld(null)
      }, wait)
    }
    const down = (event: PointerEvent): void => {
      if (event.button !== 0) return
      clearTimeout(release)
      setHeld({ value: latest.current })
    }
    // The click of a mouse comes in the task of the end of the press. The click of a touch can come later.
    const up = (event: PointerEvent): void => {
      releaseAfter(event.pointerType === "mouse" ? 0 : TAP_CLICK_WAIT)
    }
    const end = (): void => {
      releaseAfter(0)
    }
    // The capture phase comes before the focus moves.
    const listeners = [["pointerdown", down], ["pointerup", up], ["pointercancel", end], ["click", end]] as const
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true)
    return () => {
      clearTimeout(release)
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true)
    }
  }, [])
  return held === null ? value : held.value
}

/**
 * The Conditions pane of a view: the chips of the conditions of the state, the condition
 * on the selected patients in the Samples view, the condition on data types, and then the
 * condition of each field in the order of the config file.
 *
 * A change of a condition is a move to another URL, so the pane has no conditions of its
 * own. Next to each value, the pane shows the count of the value.
 *
 * Below the title, the pane has the counts of the result and the button that exports
 * every matching row. The counts are the answer to the conditions, so they are next to
 * the conditions, and they stay in sight while the conditions scroll.
 *
 * The chips are in a part with the name "Applied conditions", and "Clear all" is in the line of
 * this name. The title of the pane has the number of conditions. During a press, the
 * chips do not change.
 *
 * @param counts The counts of the result.
 * @param exportMatching The button that exports every matching row.
 * @param exportProblem The text of a problem with the export of every matching row, below the button, or `null`.
 * @param selectedPatients The number of selected patients.
 * @param samplesOfSelectedPatients The number of all samples of the selected patients, or `null` for a result without the condition on the selected patients.
 * @param today The date of today in the time zone of the browser, in the form `YYYY-MM-DD`. The periods of a `date` field end today.
 */
export function ConditionsPane({ view, config, state, counts, valueCounts, selectedPatients, samplesOfSelectedPatients = null, today, exportMatching, exportProblem = null }: Shown & { counts: Counts, valueCounts: ValueCounts, selectedPatients: number, samplesOfSelectedPatients?: number | null, today: string, exportMatching: ReactNode, exportProblem?: ReactNode }) {
  const countsOf = new Map(valueCounts.fields.map((counts) => [counts.field, counts]))
  // The chips that do not change during a press still have the addresses of the state of now, so that a press on a chip keeps a limit that the press itself applies.
  const conditions = chipsOf(view, config, state, selectedPatients)
  // The chip of the condition on the selected patients has no field.
  const hasOther = conditions.some((chip) => chip.field !== null)
  const chips = useHeldDuringPress(conditions)
    .map((chip) => ({ ...chip, href: hrefWithout(view, state, chip.field) }))
  // "Clear all" also empties an input with a text that is not a condition. The URL does not have such a text, so each range starts again with another key.
  const [cleared, setCleared] = useState(0)
  return (
    <Pane
      title="Conditions"
      icon="funnel"
      count={chips.length}
      countName={chips.length === 1 ? "condition" : "conditions"}
      top={(
        <div role="group" aria-label="Result" className="flex flex-none flex-col items-start gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2.5">
          <CountsSummary view={view} counts={counts} />
          {exportMatching}
          {exportProblem}
        </div>
      )}
    >
      {chips.length > 0 && (
        <div className="border-b border-gray-100 px-3 pt-2 pb-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-fs-tiny font-semibold text-gray-500">Applied conditions</span>
            <ButtonLink
              to={hrefOf(view, withoutConditions(state))}
              size="xs"
              icon="x"
              keepsFocus
              onPress={(event) => {
                // A press with such a key opens the address in another place, and the page stays.
                if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) setCleared(cleared + 1)
              }}
            >
              Clear all
            </ButtonLink>
          </div>
          <ConditionChips chips={chips} />
        </div>
      )}
      {view === "samples" && <SelectedPatients view={view} state={state} count={selectedPatients} samples={hasOther && samplesOfSelectedPatients !== null ? { matching: counts.samples, all: samplesOfSelectedPatients } : null} />}
      <DataTypes view={view} config={config} state={state} counts={valueCounts.dataTypes} />
      {config.filter.fields.map((field) => {
        if (field.id === "dataType") return null
        if (field.type !== "string") return <RangeField key={`${field.id} ${String(cleared)}`} view={view} config={config} state={state} field={field} today={today} />
        const counts = countsOf.get(field.id)
        return counts === undefined ? null : <ValueField key={field.id} view={view} config={config} state={state} field={field} counts={counts} />
      })}
    </Pane>
  )
}
