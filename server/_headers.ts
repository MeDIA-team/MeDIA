/**
 * The value of the `Authorization` header that a browser sends for a user name and a
 * password: `<user name>:<password>` in UTF-8, in base64. The tests create the header
 * with this code, and not with the code of the web server.
 */
export function basicHeader(user: string, password: string): string {
  return `Basic ${tokenOf(new TextEncoder().encode(`${user}:${password}`))}`
}

/** Bytes in base64. */
export function tokenOf(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
}
