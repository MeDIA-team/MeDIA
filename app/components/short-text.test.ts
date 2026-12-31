import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { END_WIDTH, WHOLE_WIDTH, shortText, textWidth } from "./short-text"

describe("textWidth", () => {
  it("counts a Japanese character, a full-width letter, and a picture as two half-width characters", () => {
    expect(textWidth("")).toBe(0)
    expect(textWidth("RNA-seq 1")).toBe(9)
    expect(textWidth("処方")).toBe(4)
    expect(textWidth("ＲＮＡ")).toBe(6)
    expect(textWidth("\u{1F9EC}")).toBe(2)
    // A half-width Katakana character is as wide as a letter.
    expect(textWidth("ｱ")).toBe(1)
  })

  it("counts a character with a separate mark one time", () => {
    // The Japanese letter with the voiced sound mark as a code point of its own, as in the name of a file from a Mac.
    expect(textWidth("か\u3099")).toBe(2)
    expect(textWidth("e\u0301")).toBe(1)
  })

  it("counts a half-width Katakana character with a half-width sound mark as two half-width characters", () => {
    // The mark has a place of its own in a half-width text, and no place of its own in "か\u3099".
    expect(textWidth("ｶﾞ")).toBe(2)
    expect(textWidth("ﾊﾟ")).toBe(2)
    expect(textWidth("ﾞ")).toBe(1)
    expect(shortText("ｶﾞ".repeat(20))).toBe("ｶﾞ".repeat(20))
    expect(shortText("ｶﾞ".repeat(21))).toBe(`${"ｶﾞ".repeat(8)}…${"ｶﾞ".repeat(11)}`)
  })
})

describe("shortText", () => {
  it("keeps a text up to the largest width, and shortens a text with one character more", () => {
    const longest = "a".repeat(WHOLE_WIDTH)
    expect(shortText("")).toBe("")
    expect(shortText(longest)).toBe(longest)
    expect(shortText(`${longest}b`)).toBe(`${"a".repeat(17)}…${"a".repeat(21)}b`)
  })

  it("keeps the start and the end of a path, so that the files of one directory look different", () => {
    const path = (name: string): string => `/lustre/projects/media/microbiome/2020/run_07/${name}`
    expect(shortText(path("R0001_S1_L001_R1.fastq.gz"))).toBe("/lustre/projects/…01_S1_L001_R1.fastq.gz")
    expect(shortText(path("R0001_S1_L001_R1.fastq.gz"))).not.toBe(shortText(path("R0001_S1_L001_R2.fastq.gz")))
  })

  it("counts a wide character as two characters", () => {
    expect(shortText("検".repeat(20))).toBe("検".repeat(20))
    expect(shortText("検".repeat(21))).toBe(`${"検".repeat(8)}…${"検".repeat(11)}`)
  })

  it("does not cut a character into its code points", () => {
    const picture = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}"
    expect(shortText("か\u3099".repeat(30))).toBe(`${"か\u3099".repeat(8)}…${"か\u3099".repeat(11)}`)
    expect(shortText(picture.repeat(30))).toBe(`${picture.repeat(8)}…${picture.repeat(11)}`)
  })

  it("has, for every text, the whole text or its start and its end in the largest width", async () => {
    const character = fc.oneof(fc.constantFrom("a", " ", "処", "\u3099", "ｶ", "ﾞ", "\u{1F9EC}", "\u200D", "\n", "…"), fc.string({ unit: "binary", minLength: 1, maxLength: 1 }))
    // Without the size, fast-check creates at most 10 characters, and no text is long.
    await fc.assert(fc.property(fc.array(character, { maxLength: 80, size: "max" }).map((characters) => characters.join("")), (text) => {
      const short = shortText(text)
      if (textWidth(text) <= WHOLE_WIDTH) {
        expect(short).toBe(text)
        return
      }
      expect(textWidth(short)).toBeLessThanOrEqual(WHOLE_WIDTH)
      // The text can have the mark itself, so one of the marks of the short text is between the start and the end.
      // A wide character can leave one half-width character free at the start and at the end. The widths of the start
      // and the end are separate, because a separate mark at the start of the end becomes one character with the mark `…`.
      expect(Array.from(short.matchAll(/…/g), ({ index }) => index).some((at) => {
        const [start, end] = [short.slice(0, at), short.slice(at + 1)]
        const startWidth = WHOLE_WIDTH - END_WIDTH - 1
        return text.startsWith(start) && textWidth(start) <= startWidth && textWidth(start) >= startWidth - 1
          && text.endsWith(end) && textWidth(end) <= END_WIDTH && textWidth(end) >= END_WIDTH - 1
      })).toBe(true)
    }), { numRuns: 500 })
  })
})
