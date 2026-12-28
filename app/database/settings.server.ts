import { availableParallelism, totalmem } from "node:os"

const MIB = 2 ** 20

/**
 * The options of a DuckDB instance for a machine with the given memory and processors.
 *
 * By default, DuckDB uses 80% of the memory and one thread for each processor. Each
 * thread of a sort or an aggregation needs its own memory, and the memory limit of
 * DuckDB does not count all memory of the process. With the default options, the
 * operating system ends the load of a large entry file in a container with a small
 * memory limit. With these options, DuckDB writes the data that does not fit in the
 * memory limit to the disk.
 */
export function duckdbOptions(memoryBytes: number, processors: number): Record<string, string> {
  const limit = Math.floor(memoryBytes * 0.4 / MIB)
  const threads = Math.max(1, Math.min(4, processors, Math.floor(limit / 200)))
  return { memory_limit: `${limit}MiB`, threads: String(threads) }
}

/** The memory that the process can use: the limit of the container, or the memory of the machine. */
export function usableMemory(): number {
  const limit = process.constrainedMemory()
  const total = totalmem()
  return limit > 0 && limit < total ? limit : total
}

/** The options of a DuckDB instance for the machine on which the process runs. */
export function machineDuckdbOptions(): Record<string, string> {
  return duckdbOptions(usableMemory(), availableParallelism())
}
