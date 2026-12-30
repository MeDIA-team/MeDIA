import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { exampleConfig } from "../data-files/_config"

import { documentsOf, startElasticsearch, type Answer, type TestElasticsearch } from "./_elasticsearch"
import { exportIndices } from "./export.server"

/** `exampleConfig()` as a deployment that uses Elasticsearch stores the config: each field has `form`. */
const CONFIG_DOCUMENT = {
  filter: {
    fields: [
      { id: "patientId", label: "Patient ID", form: { type: "chip", logic: "OR", boxWidth: "400px", boxLabel: "Patient IDs" }, type: "string" },
      { id: "sampleId", label: "Sample ID", form: { type: "chip", logic: "OR" }, type: "string" },
      { id: "dataType", label: "Data type", form: { type: "chip", logic: "AND" }, type: "string" },
      { id: "sex", label: "Sex", form: { type: "checkbox" }, type: "string" },
      { id: "age", label: "Age", form: { type: "text", boxWidth: "80px" }, type: "integer" },
      { id: "samplingDate", label: "Sampling date", form: { type: "text" }, type: "date" },
    ],
  },
  selector: {
    dataAvailabilityLabel: "Data availability",
    dataType: [
      {
        id: "microbiome",
        label: "Microbiome",
        child: [
          { id: "16sSequencing", label: "16S Sequencing" },
          { id: "metagenomeSequencing", label: "Metagenome Sequencing" },
        ],
      },
      { id: "bloodTest", label: "Blood test" },
    ],
  },
}

const ENTRIES = [
  { patientId: "P1", sampleId: "S1", dataType: "bloodTest", sex: "female", age: 34, samplingDate: "2020-04-01", IgE: "1200" },
  { patientId: "P1", sampleId: "S1", dataType: "16sSequencing", sex: "female", age: 34, samplingDate: "2020-04-01", filepath: null },
  { patientId: "P2", sampleId: "S2", dataType: "bloodTest", sex: "NA", age: 999, samplingDate: "9999-12-31" },
]

const ENTRY_FILE = [
  "{\"patientId\":\"P1\",\"sampleId\":\"S1\",\"dataType\":\"bloodTest\",\"sex\":\"female\",\"age\":34,\"samplingDate\":\"2020-04-01\",\"IgE\":\"1200\"}\n",
  "{\"patientId\":\"P1\",\"sampleId\":\"S1\",\"dataType\":\"16sSequencing\",\"sex\":\"female\",\"age\":34,\"samplingDate\":\"2020-04-01\",\"filepath\":null}\n",
  "{\"patientId\":\"P2\",\"sampleId\":\"S2\",\"dataType\":\"bloodTest\",\"sex\":\"NA\",\"age\":999,\"samplingDate\":\"9999-12-31\"}\n",
].join("")

let dir: string
let output: string
let elasticsearch: TestElasticsearch

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "media-es-export-"))
  output = join(dir, "export")
  elasticsearch = await startElasticsearch({ config: [CONFIG_DOCUMENT], data: ENTRIES })
})

afterEach(async () => {
  await elasticsearch.close()
  rmSync(dir, { recursive: true, force: true })
})

async function run(options: { force?: boolean, pageSize?: number, url?: string, directory?: string } = {}): Promise<{ exported: boolean, lines: string[] }> {
  const lines: string[] = []
  const exported = await exportIndices(options.url ?? elasticsearch.url, options.directory ?? output, { force: options.force ?? false, pageSize: options.pageSize }, (line) => {
    lines.push(line)
  })
  return { exported, lines }
}

function read(name: string): string {
  return readFileSync(join(output, name), "utf8")
}

/** Changes the parsed body of the answers to the requests for the data entries. */
function onDataPages(change: (body: Record<string, unknown>) => void): void {
  elasticsearch.change = (request, answer): Answer => {
    if (request.method !== "POST" || request.path.startsWith("/config/")) return answer
    const body = JSON.parse(answer.body) as Record<string, unknown>
    change(body)
    return { status: answer.status, body: JSON.stringify(body) }
  }
}

describe("exportIndices", () => {
  it("writes the config without form, and one line for each data entry in the order of the data index", async () => {
    expect(await run()).toEqual({
      exported: true,
      lines: [`Wrote ${output}/config.json.`, `Wrote ${output}/data.jsonl: 3 data entries.`],
    })
    expect(read("config.json")).toBe(`${JSON.stringify(exampleConfig(), null, 2)}\n`)
    expect(read("data.jsonl")).toBe(ENTRY_FILE)
    expect(readdirSync(output).sort()).toEqual(["config.json", "data.jsonl"])
  })

  it.each([
    [0, "0 data entries"],
    [1, "1 data entry"],
    [2, "2 data entries"],
  ])("writes %d lines for a data index with that number of data entries", async (count, counted) => {
    elasticsearch.indices.set("data", documentsOf(ENTRIES.slice(0, count)))
    expect((await run()).lines[1]).toBe(`Wrote ${output}/data.jsonl: ${counted}.`)
    expect(read("data.jsonl")).toBe(ENTRY_FILE.split("\n").slice(0, count).map((line) => `${line}\n`).join(""))
  })

  it.each([999, 1000, 1001, 2500])("writes every one of %d data entries with the page size of the command", async (count) => {
    const entries = Array.from({ length: count }, (_, index) => ({ patientId: `P${index % 7}`, sampleId: `S${index}`, dataType: "bloodTest" }))
    elasticsearch.indices.set("data", documentsOf(entries))
    expect((await run()).lines[1]).toBe(`Wrote ${output}/data.jsonl: ${count} data entries.`)
    const lines = read("data.jsonl").split("\n")
    expect(lines.pop()).toBe("")
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual(entries)
    const sizes = elasticsearch.requests.filter((request) => request.path.startsWith("/data/")).map((request) => (request.body as { size?: unknown }).size)
    // Elasticsearch limits a page to 10,000 documents, and the command keeps one page in memory.
    expect(sizes).toEqual([1000])
  })

  it("does not change the values of the data entries, and writes each data entry on one line", async () => {
    // Each document is the text that a client stored. Elasticsearch gives the text back as the text is.
    elasticsearch.indices.set("data", [
      "{ \"sampleId\": \"R1-20200401\",  \"patientId\": \"P1\", \"dataType\": \"bloodTest\", \"age\": 999, \"sex\": \"NA\", \"samplingDate\": \"9999-12-31\" }",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"検査 日/(初回)\":\"2020年4月1日\",\"note\":\"line 1\\nline 2\\ttab \\\"quoted\\\" back\\\\slash \\u2028 \\ud83e\\uddea\"}",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"filepath\":null,\"files\":[\"a.fastq\",\"b.fastq\"],\"run\":{\"lane\":2},\"paired\":true,\"IgE\":1200.5}",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"a\":1.0,\"b\":1e2,\"c\":-0.5,\"d\":0}",
      "{\"patientId\":\"\",\"sampleId\":7,\"samplingDate\":\"2020/04/01\",\"age\":\"34\"}",
      "{}",
    ])
    expect((await run()).exported).toBe(true)
    expect(read("data.jsonl").split("\n")).toEqual([
      "{\"sampleId\":\"R1-20200401\",\"patientId\":\"P1\",\"dataType\":\"bloodTest\",\"age\":999,\"sex\":\"NA\",\"samplingDate\":\"9999-12-31\"}",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"検査 日/(初回)\":\"2020年4月1日\",\"note\":\"line 1\\nline 2\\ttab \\\"quoted\\\" back\\\\slash \u2028 \u{1F9EA}\"}",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"filepath\":null,\"files\":[\"a.fastq\",\"b.fastq\"],\"run\":{\"lane\":2},\"paired\":true,\"IgE\":1200.5}",
      "{\"patientId\":\"P1\",\"sampleId\":\"R1-20200401\",\"dataType\":\"bloodTest\",\"a\":1,\"b\":100,\"c\":-0.5,\"d\":0}",
      "{\"patientId\":\"\",\"sampleId\":7,\"samplingDate\":\"2020/04/01\",\"age\":\"34\"}",
      "{}",
      "",
    ])
  })

  it("removes only form from the fields, and keeps the order of the keys and every other part of the document", async () => {
    elasticsearch.indices.set("config", documentsOf([{
      selector: { dataType: [{ label: "血液検査", id: "bloodTest", form: { type: "checkbox" } }], dataAvailabilityLabel: "データ" },
      version: 2,
      filter: {
        fields: [
          { type: "string", form: { type: "checkbox" }, label: "性別", id: "sex", note: "a key that the config file does not have" },
          { id: "age", label: "Age", type: "integer" },
          "not a field",
        ],
        form: { type: "text" },
      },
    }]))
    await run()
    expect(read("config.json")).toBe(`{
  "selector": {
    "dataType": [
      {
        "label": "血液検査",
        "id": "bloodTest",
        "form": {
          "type": "checkbox"
        }
      }
    ],
    "dataAvailabilityLabel": "データ"
  },
  "version": 2,
  "filter": {
    "fields": [
      {
        "type": "string",
        "label": "性別",
        "id": "sex",
        "note": "a key that the config file does not have"
      },
      {
        "id": "age",
        "label": "Age",
        "type": "integer"
      },
      "not a field"
    ],
    "form": {
      "type": "text"
    }
  }
}
`)
  })

  it.each([
    [{ filter: "no fields" }],
    [{ filter: { fields: { form: 1 } } }],
    [{ form: { type: "text" } }],
  ])("writes the document %j as the document is, because the load command checks the config file", async (document) => {
    elasticsearch.indices.set("config", documentsOf([document]))
    expect((await run()).exported).toBe(true)
    expect(JSON.parse(read("config.json"))).toEqual(document)
  })

  it("creates the output directory and the directories above", async () => {
    const directory = join(dir, "a/b/export")
    expect(await run({ directory })).toEqual({
      exported: true,
      lines: [`Wrote ${directory}/config.json.`, `Wrote ${directory}/data.jsonl: 3 data entries.`],
    })
    expect(readFileSync(join(directory, "data.jsonl"), "utf8")).toBe(ENTRY_FILE)
  })

  describe("with config.json or data.jsonl in the output directory", () => {
    const present: [string[], (directory: string) => string][] = [
      [["config.json"], (directory) => `${directory}/config.json exists`],
      [["data.jsonl"], (directory) => `${directory}/data.jsonl exists`],
      [["config.json", "data.jsonl"], (directory) => `${directory}/config.json and ${directory}/data.jsonl exist`],
    ]

    beforeEach(() => {
      mkdirSync(output)
      writeFileSync(join(output, "notes.txt"), "another file\n")
    })

    it.each(present)("fails without --force, and does not change the files, if the directory has %j", async (names, reason) => {
      for (const name of names) writeFileSync(join(output, name), `the ${name} before\n`)
      expect(await run()).toEqual({
        exported: false,
        lines: [`${reason(output)}. To replace config.json and data.jsonl, add --force.`],
      })
      expect(readdirSync(output).sort()).toEqual([...names, "notes.txt"])
      for (const name of names) expect(read(name)).toBe(`the ${name} before\n`)
      // The command fails before the command reads Elasticsearch.
      expect(elasticsearch.requests).toEqual([])
    })

    it.each(present)("replaces the files with --force if the directory has %j", async (names) => {
      for (const name of names) writeFileSync(join(output, name), `the ${name} before\n`)
      expect((await run({ force: true })).exported).toBe(true)
      expect(read("config.json")).toBe(`${JSON.stringify(exampleConfig(), null, 2)}\n`)
      expect(read("data.jsonl")).toBe(ENTRY_FILE)
      expect(read("notes.txt")).toBe("another file\n")
      expect(readdirSync(output).sort()).toEqual(["config.json", "data.jsonl", "notes.txt"])
    })

    it("does not change the files if the export fails with --force", async () => {
      writeFileSync(join(output, "config.json"), "the config.json before\n")
      writeFileSync(join(output, "data.jsonl"), "the data.jsonl before\n")
      onDataPages((body) => {
        body.timed_out = true
      })
      expect((await run({ force: true })).exported).toBe(false)
      expect(read("config.json")).toBe("the config.json before\n")
      expect(read("data.jsonl")).toBe("the data.jsonl before\n")
      expect(readdirSync(output).sort()).toEqual(["config.json", "data.jsonl", "notes.txt"])
    })

    it.each(["config.json", "data.jsonl"])("fails without --force, and does not change the file, if %s appears during the export", async (name) => {
      elasticsearch.change = (request, answer) => {
        if (request.path === "/_search/scroll" && !existsSync(join(output, name))) writeFileSync(join(output, name), "a file of another program\n")
        return answer
      }
      expect(await run()).toEqual({ exported: false, lines: [`${output}/${name} exists. To replace config.json and data.jsonl, add --force.`] })
      expect(read(name)).toBe("a file of another program\n")
      expect(readdirSync(output).sort()).toEqual([name, "notes.txt"])
    })
  })

  it("fails if the output directory is a file", async () => {
    writeFileSync(output, "a file\n")
    expect(await run()).toEqual({ exported: false, lines: [`${output} is not a directory.`] })
    expect(await run({ force: true })).toEqual({ exported: false, lines: [`${output} is not a directory.`] })
    expect(readFileSync(output, "utf8")).toBe("a file\n")
  })

  it("fails if a directory above the output directory is a file", async () => {
    writeFileSync(join(dir, "file"), "a file\n")
    const directory = join(dir, "file/export")
    const { exported, lines } = await run({ directory })
    expect(exported).toBe(false)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^The command cannot write .+ \((ENOTDIR|EEXIST)\)\.$/)
  })

  describe("after a failure", () => {
    const failures: [string, () => void | Promise<void>, (url: string) => string][] = [
      [
        "no config index",
        () => {
          elasticsearch.indices.delete("config")
        },
        (url) => `Elasticsearch answered the status 404 to POST ${url}/config/_search: index_not_found_exception, no such index [config].`,
      ],
      [
        "a config index with two documents",
        () => {
          elasticsearch.indices.set("config", documentsOf([CONFIG_DOCUMENT, CONFIG_DOCUMENT]))
        },
        (url) => `The config index of ${url} has 2 documents. The command needs a config index with one document.`,
      ],
      [
        "no data index",
        () => {
          elasticsearch.indices.delete("data")
        },
        (url) => `Elasticsearch answered the status 404 to POST ${url}/data/_search?scroll=1m: index_not_found_exception, no such index [data].`,
      ],
      [
        "a failed shard on the last page",
        () => {
          onDataPages((body) => {
            if ((body.hits as { hits: unknown[] }).hits.length < 2) body._shards = { total: 1, successful: 0, skipped: 0, failed: 1 }
          })
        },
        (url) => `The search of ${url}/_search/scroll failed on 1 of 1 shards, so the response does not have every document.`,
      ],
      [
        "fewer documents than the number that Elasticsearch reported",
        () => {
          onDataPages((body) => {
            (body.hits as { total: { value: number } }).total.value = 4
          })
        },
        () => "Elasticsearch reported 4 documents in the data index, but the command read 3 documents.",
      ],
      [
        "more documents than the number that Elasticsearch reported",
        () => {
          onDataPages((body) => {
            (body.hits as { total: { value: number } }).total.value = 1
          })
        },
        () => "Elasticsearch reported 1 document in the data index, but the command read 3 documents.",
      ],
      [
        "an Elasticsearch that stopped",
        async () => {
          await elasticsearch.close()
          elasticsearch.close = () => Promise.resolve()
        },
        (url) => `The command cannot read ${url}/config/_search (ECONNREFUSED).`,
      ],
    ]

    it.each(failures)("writes the reason, and leaves no file in the output directory, for %s", async (_name, prepare, reason) => {
      await prepare()
      expect(await run({ pageSize: 2 })).toEqual({ exported: false, lines: [reason(elasticsearch.url)] })
      expect(existsSync(output) ? readdirSync(output) : []).toEqual([])
    })

    it("writes the reason, and sends no request, for a URL that is not an Elasticsearch URL", async () => {
      const url = elasticsearch.url.replace("http://", "http://elastic:secret@")
      expect(await run({ url })).toEqual({
        exported: false,
        lines: ["The Elasticsearch URL has a user name or a password. The command reads only an Elasticsearch that answers without authentication."],
      })
      expect(elasticsearch.requests).toEqual([])
      expect(existsSync(output)).toBe(false)
    })
  })

  it("rejects for a failure that is not a failure of the export, and does not write the failure as a reason", async () => {
    const failure = new Error("The reader of the output closed.")
    const lines: string[] = []
    await expect(exportIndices(elasticsearch.url, output, { force: false }, (line) => {
      if (lines.length > 0) lines.push(line)
      else {
        lines.push(line)
        throw failure
      }
    })).rejects.toBe(failure)
    expect(lines).toEqual([`Wrote ${output}/config.json.`])
  })

  it("reads only the config index and the data index", async () => {
    elasticsearch.indices.set("sample", documentsOf([{ sampleId: "S9", patientId: "P9", dataTypes: [{ name: "bloodTest" }] }]))
    elasticsearch.indices.set("patient", documentsOf([{ patientId: "P9", samples: [{ sampleId: "S9", dataTypes: [{ name: "bloodTest" }] }] }]))
    expect((await run()).exported).toBe(true)
    expect(read("data.jsonl")).toBe(ENTRY_FILE)
    expect(elasticsearch.requests.map((request) => request.path).filter((path) => !/^\/(config|data)\/_search|^\/_search\/scroll$/.test(path))).toEqual([])
  })
})
