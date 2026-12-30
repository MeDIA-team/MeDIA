import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { basicHeader } from "./_headers"
import { credentialsCheck } from "./basic-auth"

/** A user name or a password: any text, also Japanese text and text with a colon. */
const word = fc.string({ unit: fc.oneof(fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }), fc.constantFrom(":", " ", "a")), minLength: 1, maxLength: 12 })
const credentials = fc.tuple(word, word)

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/="

describe("credentialsCheck", () => {
  it("accepts the header of the same user name and the same password", async () => {
    await fc.assert(fc.property(credentials, ([user, password]) => {
      expect(credentialsCheck(user, password)(basicHeader(user, password))).toBe(true)
    }))
  })

  it("refuses the header of another user name or another password", async () => {
    await fc.assert(fc.property(credentials, credentials, ([user, password], [otherUser, otherPassword]) => {
      // A header has the two values with a colon between, so "a" with "b:c" and "a:b" with "c" are the same header.
      fc.pre(`${user}:${password}` !== `${otherUser}:${otherPassword}`)
      expect(credentialsCheck(user, password)(basicHeader(otherUser, otherPassword))).toBe(false)
    }))
  })

  it("refuses the header with one character of the token removed, replaced, or added", async () => {
    const change = fc.record({
      kind: fc.constantFrom("remove", "replace", "add"),
      place: fc.nat(),
      character: fc.constantFrom(...BASE64.split("")),
    })
    await fc.assert(fc.property(credentials, change, ([user, password], { kind, place, character }) => {
      const token = basicHeader(user, password).slice("Basic ".length)
      const at = place % (kind === "add" ? token.length + 1 : token.length)
      const changed = token.slice(0, at) + (kind === "remove" ? "" : character) + token.slice(kind === "add" ? at : at + 1)
      fc.pre(changed !== token)
      expect(credentialsCheck(user, password)(`Basic ${changed}`)).toBe(false)
    }))
  })

  it("refuses every text that is not the scheme Basic, spaces, and the token of the user name and the password", async () => {
    const header = fc.oneof(
      fc.string({ unit: "binary" }),
      fc.tuple(fc.constantFrom("Basic", "basic", "Bearer", "Digest", ""), fc.constantFrom("", " ", "  ", "\t", ":"), fc.string({ unit: "binary-ascii", maxLength: 24 })).map((parts) => parts.join("")),
    )
    await fc.assert(fc.property(credentials, header, ([user, password], text) => {
      const token = basicHeader(user, password).slice("Basic ".length)
      fc.pre(!(/^basic +/i.test(text) && text.replace(/^basic +/i, "") === token))
      expect(credentialsCheck(user, password)(text)).toBe(false)
    }))
  })
})
