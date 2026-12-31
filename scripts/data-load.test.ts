import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../app/data-files/_config"
import { readDatabase } from "../app/database/_database"
import { expectedContent } from "../app/database/_expected"

const ROOT = join(import.meta.dirname, "..")
const ENTRIES = [
  { patientId: "P1", sampleId: "S1", dataType: "bloodTest", age: 34, IgE: "1200" },
  { patientId: "P2", sampleId: "S2", dataType: "16sSequencing" },
]

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "media-data-load-"))
  writeFileSync(join(dir, "config.json"), JSON.stringify(exampleConfig()))
  writeFileSync(join(dir, "data.jsonl"), ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

/**
 * Runs the script in a directory of the test. The script writes the database file below
 * the directory in which the script runs, and `npm run` runs a script in the directory
 * of `package.json`. Therefore, `npm run data:load` would replace the data of the developer.
 *
 * @param before Shell code that runs before the script, in the same process.
 */
function run(args: string[], before = ""): Promise<{ status: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    execFile("sh", ["-c", `${before}exec "$@"`, "sh", join(ROOT, "node_modules/.bin/tsx"), join(ROOT, "scripts/data-load.ts"), ...args], { cwd: dir }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

/**
 * Starts the script with a named pipe as the entry file, and returns after the script
 * created its new database file. The script waits until a process writes to the pipe.
 */
async function startWaiting(): Promise<ChildProcess> {
  execFileSync("mkfifo", [join(dir, "pipe.jsonl")])
  // The process that runs the script is this process, and not a child process as with the command tsx.
  const child = spawn("node", ["--import", import.meta.resolve("tsx"), join(ROOT, "scripts/data-load.ts"), "config.json", "pipe.jsonl"], { cwd: dir, stdio: "ignore" })
  while (newFiles().length === 0) await new Promise((resolve) => setTimeout(resolve, 5))
  return child
}

/** The files of the loads that did not finish. */
function newFiles(): string[] {
  return existsSync(join(dir, "data")) ? readdirSync(join(dir, "data")).filter((name) => name.includes(".tmp")) : []
}

describe("the data:load script", () => {
  it("is the script that npm run data:load runs", () => {
    const scripts = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts
    expect(scripts["data:load"]).toBe("tsx scripts/data-load.ts")
  })

  it("ends with the status 0 and writes data/media.duckdb below the directory in which the script runs", async () => {
    expect(await run(["config.json", "data.jsonl"])).toEqual({
      status: 0,
      stdout: "The two files have no error: 2 data entries, 2 samples, 2 patients.\nLoaded the two files into data/media.duckdb.\n",
      stderr: "",
    })
    expect(await readDatabase(join(dir, "data/media.duckdb"))).toEqual(expectedContent(exampleConfig(), ENTRIES, 1))
  })

  it.each([
    ["creates a database file that only its owner can change, also if the process starts with the umask 000", "000", 0o755, 0o644],
    ["keeps the umask of the process if the umask is stricter", "077", 0o700, 0o600],
  ])("%s", async (_name, umask, directory, file) => {
    expect((await run(["config.json", "data.jsonl"], `umask ${umask}; `)).status).toBe(0)
    expect(statSync(join(dir, "data")).mode & 0o777).toBe(directory)
    expect(statSync(join(dir, "data/media.duckdb")).mode & 0o777).toBe(file)
  })

  it("ends with the status 1 and writes no database file if the entry file has an error", async () => {
    writeFileSync(join(dir, "data.jsonl"), "{}\n")
    const result = await run(["config.json", "data.jsonl"])
    expect(result.status).toBe(1)
    expect(result.stdout.split("\n").slice(-3)).toEqual(["3 errors in data.jsonl.", "The command did not change data/media.duckdb.", ""])
    expect(existsSync(join(dir, "data/media.duckdb"))).toBe(false)
  })

  it("removes the files that a load left when the operating system stopped the load, also if the entry file has an error", async () => {
    const stopped = await startWaiting()
    stopped.kill("SIGKILL")
    await once(stopped, "close")
    expect(newFiles()).not.toEqual([])

    writeFileSync(join(dir, "data.jsonl"), "{}\n")
    expect((await run(["config.json", "data.jsonl"])).status).toBe(1)
    expect(newFiles()).toEqual([])
  })

  it("keeps the files of a load that runs in another process if the entry file has an error", async () => {
    const other = await startWaiting()
    const files = newFiles()
    writeFileSync(join(dir, "data.jsonl"), "{}\n")
    expect((await run(["config.json", "data.jsonl"])).status).toBe(1)
    expect(newFiles()).toEqual(files)

    const close = once(other, "close")
    await writeFile(join(dir, "pipe.jsonl"), ENTRIES.map((entry) => JSON.stringify(entry) + "\n").join(""))
    await close
    expect(other.exitCode).toBe(0)
    expect(await readDatabase(join(dir, "data/media.duckdb"))).toEqual(expectedContent(exampleConfig(), ENTRIES, 1))
    expect(newFiles()).toEqual([])
  })

  it("ends with the status 0 and writes nothing to the standard error if the output closes after the script replaced the database file", async () => {
    const child = spawn(join(ROOT, "node_modules/.bin/tsx"), [join(ROOT, "scripts/data-load.ts"), "config.json", "data.jsonl"], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] })
    let stderr = ""
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text
    })
    const close = once(child, "close")
    await once(child.stdout, "data")
    // The first line is the result of the check of the two files. The next line comes after the script replaces the file.
    child.stdout.destroy()
    await close
    expect(await readDatabase(join(dir, "data/media.duckdb"))).toEqual(expectedContent(exampleConfig(), ENTRIES, 1))
    expect({ status: child.exitCode, stderr }).toEqual({ status: 0, stderr: "" })
  })

  it.each([
    ["no argument", []],
    ["one argument", ["config.json"]],
    ["three arguments", ["config.json", "data.jsonl", "more"]],
  ])("ends with the status 1 and writes the usage for %s", async (_name, args) => {
    expect(await run(args)).toEqual({ status: 1, stdout: "", stderr: "Usage: npm run data:load -- <config file> <entry file>\n" })
    expect(existsSync(join(dir, "data"))).toBe(false)
  })

  it("ends with the status 1 and writes the reason if the script cannot replace the database file", async () => {
    // A directory with a file cannot be replaced with a file.
    mkdirSync(join(dir, "data/media.duckdb/file"), { recursive: true })
    const result = await run(["config.json", "data.jsonl"])
    expect(result.status).toBe(1)
    expect(result.stdout).toBe("The two files have no error: 2 data entries, 2 samples, 2 patients.\n")
    expect(result.stderr).toMatch(/\nThe load failed\. The command did not change data\/media\.duckdb\.\n$/)
  })

  it("does not change the database file if the script cannot write every row of the new database file", async () => {
    expect((await run(["config.json", "data.jsonl"])).status).toBe(0)
    const before = readFileSync(join(dir, "data/media.duckdb"))
    const entries = Array.from({ length: 30000 }, (_, index) => JSON.stringify({ patientId: `P${index}`, sampleId: `S${index}`, dataType: "bloodTest", note: `${index * 7919}` }) + "\n")
    writeFileSync(join(dir, "data.jsonl"), entries.join(""))
    // The operating system refuses a write after the first 500 blocks of a file, as on a disk without free space.
    const result = await run(["config.json", "data.jsonl"], "ulimit -f 500; ")
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("The load failed. The command did not change data/media.duckdb.\n")
    expect(readFileSync(join(dir, "data/media.duckdb")).equals(before)).toBe(true)
    expect(readdirSync(join(dir, "data"))).toEqual(["media.duckdb"])
  })
})
