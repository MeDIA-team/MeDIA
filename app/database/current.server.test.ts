import { describe, expect, it } from "vitest"

import { serverDatabaseFile } from "./current.server"

describe("serverDatabaseFile", () => {
  it("returns the same database file for every request, so that the process opens the file one time", () => {
    const first = serverDatabaseFile()
    try {
      expect(serverDatabaseFile()).toBe(first)
    } finally {
      first.close()
    }
  })
})
