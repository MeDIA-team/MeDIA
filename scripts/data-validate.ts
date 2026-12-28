// Checks a config file and an entry file. The command does not change the data of the app.
//
// Usage: npm run data:validate -- <config file> <entry file>

import { once } from "node:events"

import { validateFiles } from "../app/data-files/validate.server"

const args = process.argv.slice(2)
const [configPath, entryPath] = args

if (configPath === undefined || entryPath === undefined || args.length !== 2) {
  console.error("Usage: npm run data:validate -- <config file> <entry file>")
  process.exitCode = 1
} else {
  const valid = await validateFiles(configPath, entryPath, async (line) => {
    // If the reader of the output is slow, then the command waits, so that the command
    // does not keep the lines in memory.
    if (!process.stdout.write(`${line}\n`)) await once(process.stdout, "drain")
  })
  // The command sets the exit status and does not call `process.exit`, because
  // `process.exit` can end the process before the output reaches a pipe.
  process.exitCode = valid === null ? 1 : 0
}
