// Checks a config file and an entry file. The command does not change the data of the app.
//
// Usage: npm run data:validate -- <config file> <entry file>

import { validateFiles } from "../app/data-files/validate.server"

import { writeLine } from "./output"

const args = process.argv.slice(2)
const [configPath, entryPath] = args

if (configPath === undefined || entryPath === undefined || args.length !== 2) {
  console.error("Usage: npm run data:validate -- <config file> <entry file>")
  process.exitCode = 1
} else {
  const valid = await validateFiles(configPath, entryPath, writeLine)
  // The command sets the exit status and does not call `process.exit`, because
  // `process.exit` can end the process before the output reaches a pipe.
  process.exitCode = valid === null ? 1 : 0
}
