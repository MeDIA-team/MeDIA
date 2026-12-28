import type { Config } from "./config"
import { checkEntryFile, type EntryFileError, type EntryFileSummary } from "./entry-file"

/** The chunks of a file, as a stream gives them. */
export async function* chunksOf(chunks: readonly Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const chunk of chunks) {
    await Promise.resolve()
    yield chunk
  }
}

/** Checks an entry file that arrives in the given chunks, and collects the errors. */
export async function checked(content: string | readonly Uint8Array[], config: Config): Promise<{ errors: EntryFileError[], summary: EntryFileSummary }> {
  const chunks = typeof content === "string" ? [new TextEncoder().encode(content)] : content
  const errors: EntryFileError[] = []
  const summary = await checkEntryFile(chunksOf(chunks), config, (error) => {
    errors.push(error)
  })
  return { errors, summary }
}

/** The bytes, cut at the given places. A place outside the bytes cuts nothing. */
export function cut(bytes: Uint8Array, places: readonly number[]): Uint8Array[] {
  const sorted = [...new Set(places.filter((place) => place > 0 && place < bytes.length))].sort((a, b) => a - b)
  return [0, ...sorted].map((from, index) => bytes.subarray(from, sorted[index] ?? bytes.length))
}
