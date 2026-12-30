// Writes a config file and an entry file from the Elasticsearch indices of a deployment
// that uses Elasticsearch. The command does not change the data of the app.
//
// Usage: npm run es:export -- <Elasticsearch URL> <output directory> [--force]

import { once } from "node:events"

import { exportIndices } from "../app/elasticsearch/export.server"

const args = process.argv.slice(2)
const options = args.filter((arg) => arg.startsWith("-"))
const [url, directory, ...more] = args.filter((arg) => !arg.startsWith("-"))

if (url === undefined || directory === undefined || more.length > 0 || options.some((option) => option !== "--force")) {
  console.error("Usage: npm run es:export -- <Elasticsearch URL> <output directory> [--force]")
  process.exitCode = 1
} else {
  try {
    const exported = await exportIndices(url, directory, { force: options.includes("--force") }, async (line) => {
      // If the reader of the output is slow, then the command waits, so that the command
      // does not keep the lines in memory.
      if (!process.stdout.write(`${line}\n`)) await once(process.stdout, "drain")
    })
    // The command sets the exit status and does not call `process.exit`, because
    // `process.exit` can end the process before the output reaches a pipe.
    process.exitCode = exported ? 0 : 1
  } catch (error) {
    console.error(error)
    console.error("The export failed.")
    process.exitCode = 1
  }
}
