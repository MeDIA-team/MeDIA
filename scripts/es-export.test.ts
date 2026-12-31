import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { startElasticsearch, type TestElasticsearch } from "../app/elasticsearch/_elasticsearch"

const ROOT = join(import.meta.dirname, "..")
const USAGE = "Usage: npm run es:export -- <Elasticsearch URL> <output directory> [--force]\n"

const CONFIG_DOCUMENT = {
  filter: {
    fields: [
      { id: "patientId", label: "Patient ID", form: { type: "chip", logic: "OR" }, type: "string" },
      { id: "sampleId", label: "Sample ID", form: { type: "chip", logic: "OR" }, type: "string" },
      { id: "dataType", label: "Data type", form: { type: "chip", logic: "AND" }, type: "string" },
    ],
  },
  selector: { dataAvailabilityLabel: "Data availability", dataType: [{ id: "bloodTest", label: "Blood test" }] },
}
const CONFIG_FILE = `{
  "filter": {
    "fields": [
      {
        "id": "patientId",
        "label": "Patient ID",
        "type": "string"
      },
      {
        "id": "sampleId",
        "label": "Sample ID",
        "type": "string"
      },
      {
        "id": "dataType",
        "label": "Data type",
        "type": "string"
      }
    ]
  },
  "selector": {
    "dataAvailabilityLabel": "Data availability",
    "dataType": [
      {
        "id": "bloodTest",
        "label": "Blood test"
      }
    ]
  }
}
`
const ENTRIES = [
  { patientId: "P1", sampleId: "S1", dataType: "bloodTest", IgE: "1200" },
  { patientId: "P2", sampleId: "S2", dataType: "bloodTest" },
]
const ENTRY_FILE = "{\"patientId\":\"P1\",\"sampleId\":\"S1\",\"dataType\":\"bloodTest\",\"IgE\":\"1200\"}\n{\"patientId\":\"P2\",\"sampleId\":\"S2\",\"dataType\":\"bloodTest\"}\n"

let dir: string
let elasticsearch: TestElasticsearch

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "media-es-export-script-"))
  elasticsearch = await startElasticsearch({ config: [CONFIG_DOCUMENT], data: ENTRIES })
})

afterEach(async () => {
  await elasticsearch.close()
  rmSync(dir, { recursive: true, force: true })
})

/**
 * Runs the script in a directory of the test, so that a path in the arguments is a path below that directory.
 *
 * @param before Shell code that runs before the script, in the same process.
 */
function run(args: string[], before = ""): Promise<{ status: number, stdout: string, stderr: string }> {
  return new Promise((resolve) => {
    execFile("sh", ["-c", `${before}exec "$@"`, "sh", join(ROOT, "node_modules/.bin/tsx"), join(ROOT, "scripts/es-export.ts"), ...args], { cwd: dir }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : Number(error.code), stdout, stderr })
    })
  })
}

function read(path: string): string {
  return readFileSync(join(dir, path), "utf8")
}

describe("the es:export script", () => {
  it("is the script that npm run es:export runs", () => {
    const scripts = (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> }).scripts
    expect(scripts["es:export"]).toBe("tsx scripts/es-export.ts")
  })

  it("ends with the status 0 and writes the two files into the output directory", async () => {
    expect(await run([elasticsearch.url, "data/export"])).toEqual({
      status: 0,
      stdout: "Wrote data/export/config.json.\nWrote data/export/data.jsonl: 2 data entries.\n",
      stderr: "",
    })
    expect(read("data/export/config.json")).toBe(CONFIG_FILE)
    expect(read("data/export/data.jsonl")).toBe(ENTRY_FILE)
  })

  it("creates a directory and two files that only their owner can change, also if the process starts with the umask 000", async () => {
    expect((await run([elasticsearch.url, "data/export"], "umask 000; ")).status).toBe(0)
    const modes = ["data", "data/export", "data/export/config.json", "data/export/data.jsonl"].map((path) => statSync(join(dir, path)).mode & 0o777)
    expect(modes).toEqual([0o755, 0o755, 0o644, 0o644])
  })

  it("ends with the status 0 and writes nothing to the standard error if the output is closed when the script wrote the two files", async () => {
    const child = spawn(join(ROOT, "node_modules/.bin/tsx"), [join(ROOT, "scripts/es-export.ts"), elasticsearch.url, "export"], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] })
    child.stdout.destroy()
    let stderr = ""
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text
    })
    await once(child, "close")
    expect(read("export/data.jsonl")).toBe(ENTRY_FILE)
    expect({ status: child.exitCode, stderr }).toEqual({ status: 0, stderr: "" })
  })

  describe("with the two files in the output directory", () => {
    beforeEach(() => {
      mkdirSync(join(dir, "export"))
      writeFileSync(join(dir, "export/config.json"), "the config.json before\n")
      writeFileSync(join(dir, "export/data.jsonl"), "the data.jsonl before\n")
    })

    it("ends with the status 1 and does not change the two files without --force", async () => {
      expect(await run([elasticsearch.url, "export"])).toEqual({
        status: 1,
        stdout: "export/config.json and export/data.jsonl exist. To replace config.json and data.jsonl, add --force.\n",
        stderr: "",
      })
      expect(read("export/config.json")).toBe("the config.json before\n")
      expect(read("export/data.jsonl")).toBe("the data.jsonl before\n")
    })

    it.each([
      ["after the two arguments", (url: string) => [url, "export", "--force"]],
      ["between the two arguments", (url: string) => [url, "--force", "export"]],
      ["before the two arguments", (url: string) => ["--force", url, "export"]],
    ])("ends with the status 0 and replaces the two files with --force %s", async (_name, args) => {
      expect(await run(args(elasticsearch.url))).toEqual({
        status: 0,
        stdout: "Wrote export/config.json.\nWrote export/data.jsonl: 2 data entries.\n",
        stderr: "",
      })
      expect(read("export/config.json")).toBe(CONFIG_FILE)
      expect(read("export/data.jsonl")).toBe(ENTRY_FILE)
    })
  })

  it("ends with the status 1 and writes the reason if Elasticsearch does not answer", async () => {
    const { url } = elasticsearch
    await elasticsearch.close()
    elasticsearch.close = () => Promise.resolve()
    expect(await run([url, "export"])).toEqual({ status: 1, stdout: `The command cannot read ${url}/config/_search (ECONNREFUSED).\n`, stderr: "" })
    expect(existsSync(join(dir, "export"))).toBe(false)
  })

  it.each([
    ["no argument", () => []],
    ["one argument", (url: string) => [url]],
    ["three arguments", (url: string) => [url, "export", "more"]],
    ["only --force", () => ["--force"]],
    ["one argument and --force", (url: string) => [url, "--force"]],
    ["an option that the command does not have", (url: string) => [url, "export", "--overwrite"]],
    ["a short option", (url: string) => [url, "export", "-f"]],
  ])("ends with the status 1, writes the usage, and sends no request for %s", async (_name, args) => {
    expect(await run(args(elasticsearch.url))).toEqual({ status: 1, stdout: "", stderr: USAGE })
    expect(elasticsearch.requests).toEqual([])
    expect(existsSync(join(dir, "export"))).toBe(false)
  })
})
