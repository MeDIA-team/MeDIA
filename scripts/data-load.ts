// Replaces all data of the app with the content of a config file and an entry file.
//
// Usage: npm run data:load -- <config file> <entry file>

import { loadFiles } from "../app/database/load.server"
import { DATABASE_FILE } from "../app/database/schema"

import { writeLine } from "./output"
import { keepOtherUsersFromWriting } from "./umask"

const args = process.argv.slice(2)
const [configPath, entryPath] = args

if (configPath === undefined || entryPath === undefined || args.length !== 2) {
  console.error("Usage: npm run data:load -- <config file> <entry file>")
  process.exitCode = 1
} else {
  try {
    keepOtherUsersFromWriting()
    const loaded = await loadFiles(configPath, entryPath, DATABASE_FILE, writeLine)
    // The command sets the exit status and does not call `process.exit`, because
    // `process.exit` can end the process before the output reaches a pipe.
    process.exitCode = loaded ? 0 : 1
  } catch (error) {
    console.error(error)
    console.error(`The load failed. The command did not change ${DATABASE_FILE}.`)
    process.exitCode = 1
  }
}
