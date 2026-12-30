import * as fc from "fast-check"
import { describe, expect, it } from "vitest"

import { text, validConfig } from "~/data-files/_arbitraries"
import type { DataTypeNode } from "~/data-files/config"
import type { MetaFields } from "~/search/columns"
import type { Column } from "~/search/conditions"

import { findsText, foundColumns, hasFoundBelow } from "./found-columns"

const OMICS: DataTypeNode = {
  id: "omics",
  label: "Omics",
  child: [
    { id: "rna", label: "RNA-seq" },
    { id: "inner", label: "Microbiome", child: [{ id: "16s", label: "16S Sequencing" }, { id: "none", label: "Without files" }] },
  ],
}
const META: MetaFields = [{ dataType: "rna", keys: ["", "File Path", "Library"] }, { dataType: "16s", keys: ["File Path", "Run"] }]

/** The columns of the group for a text, in a short form: the data type, and the meta field after `/`. */
function found(kind: "availability" | "meta", entered: string | null, node: DataTypeNode = OMICS): string[] {
  return foundColumns(META, node, kind, entered === null ? null : findsText(entered)).map((column) => {
    if (column.kind === "field") throw new Error("A tree has no field.")
    return column.kind === "meta" ? `${column.dataType}/${column.key}` : column.dataType
  })
}

function opens(kind: "availability" | "meta", entered: string, node: DataTypeNode = OMICS): boolean {
  return hasFoundBelow(META, node, kind, findsText(entered))
}

describe("findsText", () => {
  it("finds a text in any place of a name, without regard to the case of the letters A to Z, and compares the case of other letters", () => {
    expect(findsText("path")("File Path")).toBe(true)
    expect(findsText("FILE")("file path")).toBe(true)
    expect(findsText("paths")("File Path")).toBe(false)
    expect(findsText("処方")("処方 (Medication data)")).toBe(true)
    expect(findsText("\u00C9")("\u00E9")).toBe(false)
  })
})

describe("foundColumns", () => {
  it("has every column without a text", () => {
    expect(found("availability", null)).toEqual(["rna", "16s", "none"])
    expect(found("meta", null)).toEqual(["rna/", "rna/File Path", "rna/Library", "16s/File Path", "16s/Run"])
  })

  it("has the meta fields with the text in their names, and no data availability column for such a text", () => {
    expect(found("meta", "path")).toEqual(["rna/File Path", "16s/File Path"])
    expect(found("availability", "path")).toEqual([])
    // The pane shows a meta field with an empty name with this text.
    expect(found("meta", "empty text")).toEqual(["rna/"])
  })

  it("has every column of a data type and of a group with the text in its name", () => {
    expect(found("availability", "rna")).toEqual(["rna"])
    expect(found("meta", "rna")).toEqual(["rna/", "rna/File Path", "rna/Library"])
    expect(found("availability", "microb")).toEqual(["16s", "none"])
    expect(found("meta", "omics")).toEqual(found("meta", null))
  })

  it("finds the header of the column in the table, which has the name of the data type and the name of the meta field", () => {
    expect(found("meta", "RNA-seq: File")).toEqual(["rna/File Path"])
    expect(found("meta", "Omics: File")).toEqual([])
  })

  it("has no column for a text that no name has", () => {
    expect(found("meta", "xyz")).toEqual([])
    expect(found("availability", "xyz")).toEqual([])
  })

  it("names an item with an empty label with its id", () => {
    expect(found("availability", "blood", { id: "bloodTest", label: "" })).toEqual(["bloodTest"])
  })

  it("has, for every config file and every text, the columns with the text in a name on the way from the top of the tree to the column", async () => {
    const cases = validConfig().chain((config) => fc.record({
      nodes: fc.constant(config.selector.dataType),
      keys: fc.array(text(), { minLength: 1, maxLength: 3 }),
      entered: fc.oneof(text(), fc.constantFrom("a", "A", ": ", "")),
    }))
    await fc.assert(fc.property(cases, ({ nodes, keys, entered }) => {
      const lower = (name: string): string => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
      const has = (name: string): boolean => lower(name).includes(lower(entered))
      const different = [...new Set(keys)]
      const leaves = (items: readonly DataTypeNode[], above: readonly string[]): { id: string, names: string[] }[] => items.flatMap((item) => {
        const names = [...above, item.label === "" ? item.id : item.label]
        return item.child === undefined ? [{ id: item.id, names }] : leaves(item.child, names)
      })
      const all = leaves(nodes, [])
      const metaFields = all.map(({ id }) => ({ dataType: id, keys: different }))
      const columns = (kind: "availability" | "meta"): Column[] => nodes.flatMap((node) => foundColumns(metaFields, node, kind, findsText(entered)))
      expect(columns("availability")).toEqual(all.filter(({ names }) => names.some(has)).map(({ id }): Column => ({ kind: "availability", dataType: id })))
      expect(columns("meta")).toEqual(all.flatMap(({ id, names }) => different
        .filter((key) => names.some(has) || has(`${names.at(-1) ?? ""}: ${key === "" ? "(empty text)" : key}`))
        .map((key): Column => ({ kind: "meta", dataType: id, key }))))
    }))
  })
})

describe("hasFoundBelow", () => {
  it("is true for an item with the text in a name below the item", () => {
    expect(opens("meta", "path")).toBe(true)
    expect(opens("meta", "library", { id: "rna", label: "RNA-seq" })).toBe(true)
    expect(opens("availability", "16S")).toBe(true)
    expect(opens("meta", "RNA-seq: File")).toBe(true)
  })

  it("is false for an item with the text only in its own name, which can have very many columns", () => {
    expect(opens("meta", "omics")).toBe(false)
    expect(opens("meta", "rna", { id: "rna", label: "RNA-seq" })).toBe(false)
    // The group above the data type opens, so that a person sees the data type.
    expect(opens("meta", "rna")).toBe(true)
  })

  it("does not count an item without a column of the tree, which the pane does not show", () => {
    expect(opens("availability", "without")).toBe(true)
    expect(opens("meta", "without")).toBe(false)
  })

  it("is false for a data type in the tree of the data availability, which has no item below", () => {
    expect(opens("availability", "path", { id: "rna", label: "RNA-seq" })).toBe(false)
  })
})
