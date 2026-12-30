/** The address of the instance that the tests drive. */
export const BASE_URL = process.env.MEDIA_E2E_BASE_URL ?? "http://localhost:8080"

/**
 * The user name and the password of the Basic authentication of the instance, or
 * `null` for an instance that answers without authentication.
 */
export const CREDENTIALS = credentialsOf(process.env.MEDIA_E2E_BASIC_USER ?? "", process.env.MEDIA_E2E_BASIC_PASS ?? "")

function credentialsOf(username: string, password: string): { username: string, password: string } | null {
  if (username === "" && password === "") return null
  // With only one of the two values, the tests would run as if the instance had no authentication.
  if (username === "" || password === "") throw new Error("Set both MEDIA_E2E_BASIC_USER and MEDIA_E2E_BASIC_PASS, or neither of the two.")
  return { username, password }
}

/**
 * Fails with the reason if the instance answers with the status 401. Without this
 * check, a test would wait for a view that never appears, and the reason would not be clear.
 */
export function expectAccepted(status: number | undefined): void {
  if (status === 401) {
    throw new Error("The instance requires Basic authentication, and the tests have no credentials or other credentials. Set MEDIA_E2E_BASIC_USER and MEDIA_E2E_BASIC_PASS (docs/development.md).")
  }
}
