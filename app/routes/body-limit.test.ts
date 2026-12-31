import { describe, expect, it } from "vitest"

import { TSV_FIELD } from "~/search/tsv-request"
import { BODY_LIMIT } from "~/search/view-request"

import * as matchingIds from "./matching-ids"
import * as result from "./result"
import * as tsv from "./tsv"
import * as values from "./values"

const FORM = "application/x-www-form-urlencoded"

/** Each route that reads the body of a request, with the start of a body that the route reads. */
const ROUTES = [
  { path: "/result/samples", route: result, type: "application/json", start: "" },
  { path: "/matching-ids/patients", route: matchingIds, type: "application/json", start: "" },
  { path: "/values?view=samples&field=sex&text=fe", route: values, type: "application/json", start: "" },
  { path: "/tsv/samples", route: tsv, type: FORM, start: `${TSV_FIELD}=` },
]

/** Calls the action of a route with a body of the size, in bytes. The body is the JSON of one text, which no route accepts. */
async function answer({ path, route, type, start }: (typeof ROUTES)[number], size: number): Promise<unknown> {
  const request = new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": type },
    body: `${start}"${"x".repeat(size - start.length - 2)}"`,
  })
  const args = { request, params: { view: path.split("/")[2] } } as unknown as Parameters<typeof result.action>[0] & Parameters<typeof values.action>[0]
  try {
    return await route.action(args)
  } catch (error) {
    return error
  }
}

describe("a route that reads the body of a request", () => {
  it.each(ROUTES)("answers a body that is one byte larger than the largest size with the status 413, and reads a body of the largest size: $path", async (one) => {
    expect(await answer(one, BODY_LIMIT + 1)).toMatchObject({ status: 413 })
    expect(await answer(one, BODY_LIMIT)).toMatchObject({ status: 400 })
  })
})
