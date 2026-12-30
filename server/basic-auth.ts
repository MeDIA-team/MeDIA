import { createHash, timingSafeEqual } from "node:crypto"
import type { IncomingMessage, ServerResponse } from "node:http"

import type { BasicAuth } from "./settings"

/**
 * The header with which the web server asks a browser for the credentials. `charset`
 * tells the browser to send the user name and the password in UTF-8.
 */
const CHALLENGE = "Basic realm=\"MeDIA\", charset=\"UTF-8\""

/** The body of the answer to a request without the credentials. */
const REFUSAL = "The web server requires a user name and a password.\n"

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest()
}

/**
 * Returns a function that tells whether the value of an `Authorization` header has
 * the user name and the password.
 *
 * A header has the two values as `<user name>:<password>` in base64. The function
 * compares the text in base64 and does not decode the header, so a header has the
 * credentials only if the header is the scheme `Basic` and exactly that text.
 */
export function credentialsCheck(user: string, password: string): (header: string | undefined) => boolean {
  const expected = digest(Buffer.from(`${user}:${password}`, "utf8").toString("base64"))
  return (header) => {
    const token = /^basic +([^ ]+)$/i.exec(header ?? "")?.[1]
    // The comparison of two digests takes the same time for every header. A comparison
    // that stops at the first different character would tell how much of a header is right.
    return token !== undefined && timingSafeEqual(digest(token), expected)
  }
}

/**
 * Returns the middleware that answers a request without the credentials with the
 * status 401, and passes a request with the credentials to the next middleware. If
 * the Basic authentication is off, then the middleware passes every request.
 */
export function requireBasicAuth(auth: BasicAuth): (request: IncomingMessage, response: ServerResponse, next: () => void) => void {
  if (!auth.enabled) {
    return (_request, _response, next) => {
      next()
    }
  }
  const hasCredentials = credentialsCheck(auth.user, auth.password)
  return (request, response, next) => {
    if (hasCredentials(request.headers.authorization)) {
      next()
      return
    }
    response.writeHead(401, { "WWW-Authenticate": CHALLENGE, "Content-Type": "text/plain; charset=utf-8" })
    response.end(REFUSAL)
  }
}
