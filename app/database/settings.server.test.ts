import { describe, expect, it } from "vitest"

import { duckdbOptions, loadDuckdbOptions, usableMemory } from "./settings.server"

const GIB = 2 ** 30

describe("duckdbOptions", () => {
  it.each([
    ["a container with 1 GiB", GIB, 32, { memory_limit: "409MiB", threads: "2" }],
    ["a container with 2 GiB", 2 * GIB, 32, { memory_limit: "819MiB", threads: "4" }],
    ["a machine with 64 GiB and 32 processors", 64 * GIB, 32, { memory_limit: "26214MiB", threads: "4" }],
    ["a machine with 64 GiB and 2 processors", 64 * GIB, 2, { memory_limit: "26214MiB", threads: "2" }],
    ["a machine with 1 processor", 8 * GIB, 1, { memory_limit: "3276MiB", threads: "1" }],
    ["a container with 256 MiB", GIB / 4, 32, { memory_limit: "102MiB", threads: "1" }],
    ["a memory just below the memory for two threads", 1000 * 2 ** 20 - 1, 32, { memory_limit: "399MiB", threads: "1" }],
    ["the memory for two threads", 1000 * 2 ** 20, 32, { memory_limit: "400MiB", threads: "2" }],
  ])("gives DuckDB 40%% of the memory, and one thread for each 200 MiB up to four threads, for %s", (_name, memory, processors, options) => {
    expect(duckdbOptions(memory, processors)).toEqual(options)
  })
})

describe("loadDuckdbOptions", () => {
  it.each([
    ["a container with 1.5 GiB", 1.5 * GIB, 32, { memory_limit: "614MiB", threads: "2" }],
    ["a container with 3 GiB", 3 * GIB, 32, { memory_limit: "1228MiB", threads: "2" }],
    ["a machine with 64 GiB and 32 processors", 64 * GIB, 32, { memory_limit: "26214MiB", threads: "2" }],
    ["a machine with 1 processor", 8 * GIB, 1, { memory_limit: "3276MiB", threads: "1" }],
    ["a container with 256 MiB", GIB / 4, 32, { memory_limit: "102MiB", threads: "1" }],
  ])("gives DuckDB the memory limit of duckdbOptions and at most two threads for %s", (_name, memory, processors, options) => {
    expect(loadDuckdbOptions(memory, processors)).toEqual(options)
  })
})

describe("usableMemory", () => {
  it.each([
    ["the limit of the container", 1 * GIB, 64 * GIB, 1 * GIB],
    ["the memory of the machine if the limit is larger, because a container without a limit has a very large number", 2 ** 64, 64 * GIB, 64 * GIB],
    ["the memory of the machine if the operating system reports no limit", 0, 64 * GIB, 64 * GIB],
  ])("returns %s", (_name, limit, total, memory) => {
    expect(usableMemory(limit, total)).toBe(memory)
  })
})
