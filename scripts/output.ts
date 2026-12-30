import { once } from "node:events"

let closed = false
process.stdout.on("error", () => {
  closed = true
})

/**
 * Writes one line to the output of a command.
 *
 * If the reader of the output is slow, then the function waits, so that the command does
 * not keep the lines in memory. If the output fails, for example because the reader
 * closed the output, then the function writes nothing more and does not reject, so that
 * the command continues and the result of the command decides the exit status.
 */
export async function writeLine(line: string): Promise<void> {
  if (closed) return
  if (!process.stdout.write(`${line}\n`)) await once(process.stdout, "drain").catch(() => undefined)
}
