/** The Basic authentication of the web server: off, or the credentials that every request must have. */
export type BasicAuth = { enabled: false } | { enabled: true, user: string, password: string }

export interface Settings {
  /** The port on which the web server listens. */
  port: number
  basicAuth: BasicAuth
}

type Environment = Readonly<Record<string, string | undefined>>

function portOf(env: Environment, errors: string[]): number {
  const value = env.PORT ?? ""
  const port = /^[0-9]+$/.test(value) ? Number(value) : 0
  if (port < 1 || port > 65535) errors.push(`PORT is ${JSON.stringify(value)}. Set PORT to a port number from 1 to 65535.`)
  return port
}

/**
 * A value of `BASIC_ENABLED` other than `true`, `false`, and the empty value is an
 * error. If such a value turned the authentication off, then a mistake in the value
 * would run a deployment without authentication.
 *
 * A message never has the user name or the password, because the messages go to the
 * log of the container.
 */
function basicAuthOf(env: Environment, errors: string[]): BasicAuth {
  const enabled = env.BASIC_ENABLED ?? ""
  if (enabled === "" || enabled === "false") return { enabled: false }
  if (enabled !== "true") {
    errors.push(`BASIC_ENABLED is ${JSON.stringify(enabled)}. Set BASIC_ENABLED to true or false.`)
    return { enabled: false }
  }
  const user = env.BASIC_AUTH_USER ?? ""
  const password = env.BASIC_AUTH_PASS ?? ""
  if (user === "") errors.push("BASIC_ENABLED is true, but BASIC_AUTH_USER is empty. Set a user name.")
  if (password === "") errors.push("BASIC_ENABLED is true, but BASIC_AUTH_PASS is empty. Set a password.")
  return { enabled: true, user, password }
}

/**
 * Reads the settings of the web server from the environment variables. If a variable
 * has a wrong value, then the result has one message for each wrong variable, and no
 * settings.
 */
export function settingsOf(env: Environment): { settings: Settings } | { errors: string[] } {
  const errors: string[] = []
  const settings = { port: portOf(env, errors), basicAuth: basicAuthOf(env, errors) }
  return errors.length > 0 ? { errors } : { settings }
}
