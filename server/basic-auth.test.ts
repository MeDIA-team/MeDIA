import { describe, expect, it } from "vitest"

import { basicHeader, tokenOf } from "./_headers"
import { credentialsCheck } from "./basic-auth"

const USER = "media"
const PASSWORD = "open sesame"
const HEADER = basicHeader(USER, PASSWORD)
const TOKEN = HEADER.slice("Basic ".length)

describe("credentialsCheck", () => {
  it.each([
    ["the scheme Basic", HEADER],
    ["the scheme in lower case", `basic ${TOKEN}`],
    ["the scheme in upper case", `BASIC ${TOKEN}`],
    ["several spaces after the scheme", `Basic    ${TOKEN}`],
  ])("accepts the header with the user name and the password: %s", (_name, header) => {
    expect(credentialsCheck(USER, PASSWORD)(header)).toBe(true)
  })

  it.each([
    ["no header", undefined],
    ["an empty header", ""],
    ["only the scheme", "Basic"],
    ["the scheme and a space", "Basic "],
    ["the token without the scheme", TOKEN],
    ["the token with another scheme", `Bearer ${TOKEN}`],
    ["a tab after the scheme", `Basic\t${TOKEN}`],
    ["no space after the scheme", `Basic${TOKEN}`],
    ["a space before the scheme", ` ${HEADER}`],
    ["a space after the token", `${HEADER} `],
    ["a word after the token", `${HEADER} x`],
    ["a character after the token", `${HEADER}x`],
    ["the header two times", `${HEADER}, ${HEADER}`],
    ["the token without the last character", HEADER.slice(0, -1)],
    ["the token in lower case", `Basic ${TOKEN.toLowerCase()}`],
    ["the user name and the password that are not in base64", `Basic ${USER}:${PASSWORD}`],
    ["text that is not base64", "Basic !!!"],
    ["only the user name", basicHeader(USER, "").slice(0, -1)],
    ["the user name and an empty password", basicHeader(USER, "")],
    ["an empty user name and the password", basicHeader("", PASSWORD)],
    ["an empty user name and an empty password", basicHeader("", "")],
    ["the password without the last character", basicHeader(USER, PASSWORD.slice(0, -1))],
    ["the password with one more character", basicHeader(USER, `${PASSWORD}x`)],
    ["the password with a space at the end", basicHeader(USER, `${PASSWORD} `)],
    ["the user name in upper case", basicHeader(USER.toUpperCase(), PASSWORD)],
    ["the password in upper case", basicHeader(USER, PASSWORD.toUpperCase())],
    ["the user name and the password in the other order", basicHeader(PASSWORD, USER)],
    ["the password two times", basicHeader(USER, `${PASSWORD}:${PASSWORD}`)],
  ])("refuses %s", (_name, header) => {
    expect(credentialsCheck(USER, PASSWORD)(header)).toBe(false)
  })

  it("accepts a user name and a password with spaces at both ends only with the spaces", () => {
    const check = credentialsCheck(" media ", " open sesame ")
    expect(check(basicHeader(" media ", " open sesame "))).toBe(true)
    expect(check(basicHeader("media", " open sesame "))).toBe(false)
    expect(check(basicHeader(" media ", "open sesame"))).toBe(false)
    expect(check(basicHeader(" media ", " open sesame"))).toBe(false)
  })

  it("accepts a user name and a password with upper case only in the same case", () => {
    const check = credentialsCheck("Media", "Open Sesame")
    expect(check(basicHeader("Media", "Open Sesame"))).toBe(true)
    expect(check(basicHeader("media", "Open Sesame"))).toBe(false)
    expect(check(basicHeader("Media", "open sesame"))).toBe(false)
    expect(check(basicHeader("MEDIA", "OPEN SESAME"))).toBe(false)
  })

  it("accepts a password with a colon, and refuses the part of the password before the colon", () => {
    const check = credentialsCheck("media", "a:b")
    expect(check(basicHeader("media", "a:b"))).toBe(true)
    expect(check(basicHeader("media", "a"))).toBe(false)
  })

  it("accepts a user name and a password in Japanese in UTF-8, and refuses the same text in another encoding", () => {
    const check = credentialsCheck("利用者", "パスワード")
    expect(check(basicHeader("利用者", "パスワード"))).toBe(true)
    // "利用者:パスワード" in Shift_JIS.
    const shiftJis = new Uint8Array([0x97, 0x98, 0x97, 0x70, 0x8e, 0xd2, 0x3a, 0x83, 0x70, 0x83, 0x58, 0x83, 0x8f, 0x81, 0x5b, 0x83, 0x68])
    expect(check(`Basic ${tokenOf(shiftJis)}`)).toBe(false)
  })

  it("accepts a user name and a password in Latin letters with accents in UTF-8, and refuses the same text in ISO-8859-1", () => {
    const check = credentialsCheck("müller", "café")
    expect(check(basicHeader("müller", "café"))).toBe(true)
    const latin1 = Uint8Array.from("müller:café", (character) => character.charCodeAt(0))
    expect(check(`Basic ${tokenOf(latin1)}`)).toBe(false)
  })
})
