/** The width of the longest text that a cell of the table shows as it is, in half-width characters. */
export const WHOLE_WIDTH = 40

/** The width of the end of a long text that a cell shows, in half-width characters. */
export const END_WIDTH = 22

/** The mark between the start and the end of a long text. */
const MARK = "…"

/** The characters that are as wide as two half-width characters: Chinese, Japanese, and Korean characters, full-width letters, and pictures, and a half-width Katakana character together with its half-width sound mark. */
const WIDE = /^[\uFF66-\uFF9D][\uFF9E\uFF9F]|^[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF01-\uFF60\uFFE0-\uFFE6\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u

// A character that a person sees can have more than one code point, for example a Japanese letter with a separate voiced sound mark in the name of a file.
const characters = new Intl.Segmenter("en", { granularity: "grapheme" })

function widthOf(character: string): number {
  return WIDE.test(character) ? 2 : 1
}

/** The width of a text in half-width characters. */
export function textWidth(text: string): number {
  return Array.from(characters.segment(text), ({ segment }) => widthOf(segment)).reduce((sum, width) => sum + width, 0)
}

/** The first characters of a list that fit into a width. */
function fitting(list: readonly string[], width: number): string[] {
  let left = width
  const end = list.findIndex((character) => {
    left -= widthOf(character)
    return left < 0
  })
  return end < 0 ? [...list] : list.slice(0, end)
}

/**
 * The text of a value in a cell of the table. A long value is its start, `…`, and its
 * end. Long values such as the paths of the files of one directory often differ only at
 * the end, so without the end, different values look the same.
 */
export function shortText(value: string): string {
  // Every character has at least one unit of a text, so a text with a few units is not long, also if each character is wide.
  if (value.length * 2 <= WHOLE_WIDTH) return value
  if (textWidth(value) <= WHOLE_WIDTH) return value
  const list = Array.from(characters.segment(value), ({ segment }) => segment)
  const start = fitting(list, WHOLE_WIDTH - END_WIDTH - MARK.length)
  const end = fitting(list.toReversed(), END_WIDTH).toReversed()
  return start.join("") + MARK + end.join("")
}
