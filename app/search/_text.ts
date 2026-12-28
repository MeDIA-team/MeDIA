/** The parts of a text, joined. */
export async function joined(parts: AsyncIterable<string>): Promise<string> {
  let text = ""
  for await (const part of parts) text += part
  return text
}
