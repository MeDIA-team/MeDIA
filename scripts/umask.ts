/**
 * Makes sure that only the owner can change the files that the process creates.
 *
 * Some versions of Docker start the commands of `docker compose exec` with the umask 000.
 * With this umask, every user of the host can change the files that a command writes into
 * the data directory. The function only adds bits to the umask, so a stricter umask stays.
 */
export function keepOtherUsersFromWriting(): void {
  // A call of `process.umask` without a mask is deprecated, so the first call sets a mask to read the umask from before.
  process.umask(process.umask(0o022) | 0o022)
}
