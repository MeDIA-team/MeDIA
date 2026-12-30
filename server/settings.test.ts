import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { settingsOf } from "./settings"

const PASSWORD = "s3cret-Zx9"
const WITH_CREDENTIALS = { PORT: "8080", BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: PASSWORD }

describe("settingsOf", () => {
  it.each([
    ["BASIC_ENABLED is not set", {}],
    ["BASIC_ENABLED is empty", { BASIC_ENABLED: "" }],
    ["BASIC_ENABLED is false", { BASIC_ENABLED: "false" }],
    ["BASIC_ENABLED is false and the credentials are set", { BASIC_ENABLED: "false", BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: PASSWORD }],
    ["BASIC_ENABLED is not set and the credentials are set", { BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: PASSWORD }],
  ])("returns no Basic authentication if %s", (_name, env) => {
    expect(settingsOf({ PORT: "8080", ...env })).toEqual({ settings: { port: 8080, basicAuth: { enabled: false } } })
  })

  it.each([
    ["plain", "media", PASSWORD],
    ["with spaces at both ends", " media ", " pass word "],
    ["with a colon, a dollar sign, a number sign, and quotes", "media", "a:b$c #d'e\"f"],
    ["in Japanese", "利用者", "パスワード"],
    ["of one character", "u", "p"],
  ])("returns the user name and the password as they are if BASIC_ENABLED is true: %s", (_name, user, password) => {
    expect(settingsOf({ PORT: "8080", BASIC_ENABLED: "true", BASIC_AUTH_USER: user, BASIC_AUTH_PASS: password }))
      .toEqual({ settings: { port: 8080, basicAuth: { enabled: true, user, password } } })
  })

  it.each(["True", "TRUE", "ture", "1", "0", "yes", "on", "False", " true", "true ", "true\n", "\"true\""])("returns an error, and no settings, for the value %j of BASIC_ENABLED", (value) => {
    expect(settingsOf({ ...WITH_CREDENTIALS, BASIC_ENABLED: value })).toEqual({
      errors: [`BASIC_ENABLED is ${JSON.stringify(value)}. Set BASIC_ENABLED to true or false.`],
    })
  })

  it("returns an error for every value of BASIC_ENABLED other than true, false, and the empty value", async () => {
    await fc.assert(fc.property(fc.string({ unit: "binary" }), (value) => {
      fc.pre(!["", "true", "false"].includes(value))
      expect(settingsOf({ ...WITH_CREDENTIALS, BASIC_ENABLED: value })).toEqual({ errors: [expect.stringContaining("BASIC_ENABLED") as unknown] })
    }))
  })

  it.each([
    ["the user name is empty", { BASIC_AUTH_USER: "", BASIC_AUTH_PASS: PASSWORD }, ["BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name."]],
    ["the user name is not set", { BASIC_AUTH_PASS: PASSWORD }, ["BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name."]],
    ["the password is empty", { BASIC_AUTH_USER: "media", BASIC_AUTH_PASS: "" }, ["BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password."]],
    ["the password is not set", { BASIC_AUTH_USER: "media" }, ["BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password."]],
    ["the two values are not set", {}, [
      "BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name.",
      "BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password.",
    ]],
  ])("returns an error, and no settings, if BASIC_ENABLED is true and %s", (_name, env, errors) => {
    expect(settingsOf({ PORT: "8080", BASIC_ENABLED: "true", ...env })).toEqual({ errors })
  })

  it.each([
    ["the user name is empty", { BASIC_ENABLED: "true", BASIC_AUTH_USER: "", BASIC_AUTH_PASS: PASSWORD }],
    ["BASIC_ENABLED has a wrong value", { BASIC_ENABLED: "yes", BASIC_AUTH_USER: "media-Qw7", BASIC_AUTH_PASS: PASSWORD }],
    ["the password is empty", { BASIC_ENABLED: "true", BASIC_AUTH_USER: "media-Qw7", BASIC_AUTH_PASS: "" }],
    ["the port is wrong", { BASIC_ENABLED: "true", BASIC_AUTH_USER: "media-Qw7", BASIC_AUTH_PASS: PASSWORD, PORT: "x" }],
  ])("writes neither the user name nor the password into an error if %s", (_name, env) => {
    const result = settingsOf({ PORT: "8080", ...env })
    const text = JSON.stringify(result)
    expect(result).toHaveProperty("errors")
    expect(text).not.toContain(PASSWORD)
    expect(text).not.toContain("media-Qw7")
  })

  it.each(["1", "80", "8080", "65535"])("returns the port %s", (value) => {
    expect(settingsOf({ PORT: value })).toEqual({ settings: { port: Number(value), basicAuth: { enabled: false } } })
  })

  it.each([undefined, "", "0", "65536", "-1", "80a", "8080.0", " 8080", "8080 ", "0x50", "1e3", "８０８０", "99999999999999999999"])("returns an error, and no settings, for the value %j of PORT", (value) => {
    expect(settingsOf({ PORT: value })).toEqual({
      errors: [`PORT is ${JSON.stringify(value ?? "")}. Set PORT to a port number from 1 to 65535.`],
    })
  })

  it("returns one error for each wrong variable", () => {
    expect(settingsOf({ PORT: "", BASIC_ENABLED: "true", BASIC_AUTH_USER: "", BASIC_AUTH_PASS: "" })).toEqual({
      errors: [
        "PORT is \"\". Set PORT to a port number from 1 to 65535.",
        "BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name.",
        "BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password.",
      ],
    })
  })
})
