import { once } from "node:events"

/**
 * Writes one line to the output of a command.
 *
 * If the reader of the output is slow, then the function waits, so that the command does
 * not keep the lines in memory.
 */
export async function writeLine(line: string): Promise<void> {
  if (!process.stdout.write(`${line}\n`)) await once(process.stdout, "drain")
}
