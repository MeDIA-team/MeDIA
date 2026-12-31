# Testing

This document defines the kinds of tests, the rules for a new test, what a test can replace with a mock, and how the tests stay independent. [development.md](development.md) has the commands that run the tests.

## Kinds of tests

The failure that a test finds decides the kind of the test. The tool does not decide the kind.

| Kind | Failure that the test finds | Tool | File name |
|---|---|---|---|
| Property | Two rules contradict each other, or the code misses a boundary | fast-check | `*.pbt.test.ts`. A unit test file can also have a property. |
| Unit | The code does not do what the specification defines | vitest | `*.test.ts`, `*.test.tsx` |
| End-to-end (e2e) | A view does not appear, or an operation does not finish | Playwright, against a running instance | `tests/e2e/*.spec.ts` |

- Put a test file next to the file that the test checks. vitest collects the test files in `app/`, `scripts/`, and `server/`, and the files `tests/*.test.ts`. Playwright collects the files in `tests/e2e/`.
- A unit test of a component renders the component to a string. The unit tests have no DOM environment, so the e2e tests check what a component does after the hydration.
- If only tests use a helper or a fixture, then start the name of the file with `_`.
- Write a test name in the form `describe("<target>")` and `it("<condition and expected result>")`. Write the invariant in the name without making the invariant weaker.

## Rules for a new test

A test exists to find a bug. Before you add a test, search for a test of the same invariant.

- To fix a bug, first write a test that fails because of the bug. Write the test in the lowest layer that reproduces the bug: a unit test, and then an e2e test.
- Include boundary values, error cases, and cases in which a result must be absent.
- Do not create an expected value with the code that the test checks. Count the expected value from the source data with separate code. For example, a test of a count reads the entry file and counts the samples.
- If a unit test and a property check the same rule, then keep the property. Keep a unit test for an input that the property cannot create, or for a boundary that a random input rarely meets.
- "The function does not throw" is not a property. A property is a relation between the input and the output.
- Import fast-check as `import * as fc from "fast-check"`, and give `fc.string()` a `unit`. Without a `unit`, `fc.string()` creates only printable ASCII characters, so a property never meets a tab character, a newline character, or Japanese text. ESLint reports an `fc.string()` without a `unit` as an error.
- Do not write a test that checks only the order of calls, a test of an invariant that the lint, the types, or another test checks, or a test of a detail of a view that does not matter to a user.
- If a test fails only sometimes, then find the cause. Do not hide the failure with a retry.

A rule that is either true or false for the sources is a test, not a sentence in a document. For example, `scripts/compose.test.ts` checks the values that two or more files must share, such as the port of the app and the name of the app image.

## Mock boundary

A test can replace only the outside of MeDIA with a mock: the Elasticsearch that `es:export` reads, the memory limit of the container, the time, and random numbers.

The unit tests have no browser. Therefore, a unit test of code that runs in a browser can also replace the local storage of the browser, the clipboard of the browser, and the request to the web server. The e2e tests check the same code with a real browser and a real web server.

An e2e test can replace a part of the browser or an answer of the web server only to create a case that the running instance and the browser of the tests do not create. Examples are an answer with an error, a full local storage, and a page without the Clipboard API. The test replaces only the part that the case needs.

The unit tests have no build of the app. Therefore, a unit test of the web server gives the web server a request handler of the test in place of the app. The e2e tests check the web server together with the app.

The unit tests have no Elasticsearch. Therefore, a unit test of `es:export` starts an HTTP server of the test in place of Elasticsearch (`app/elasticsearch/_elasticsearch.ts`). The HTTP server answers in the form of the responses of Elasticsearch 7.13.1, the version of a MeDIA deployment that uses Elasticsearch. No test runs `es:export` with a real Elasticsearch. Therefore, if you change a request that `es:export` sends, then run `es:export` by hand with a real Elasticsearch.

A test does not replace DuckDB with a mock. The conditions and the counts are queries on the database file, so a test with a mock cannot find a wrong query. A test that needs data writes a real database file.

## Independence of the tests

The tests share no state, and the result of a test does not depend on the order of the tests. A test that needs a file creates the file in a temporary directory of its own.

The e2e tests follow these rules:

- The e2e tests do not build the app and do not start the app. The tests get the address of a running instance from the environment variable `MEDIA_E2E_BASE_URL`. Therefore, the same tests run against the dev server and against a deployment.
- The e2e tests do not load data and do not change data. The instance must have the synthetic data that `tests/example-data.ts` writes with the default arguments. A test counts each expected value from the same data entries (`tests/e2e/_data.ts`). Before the other tests, a check compares every value of the instance with the data entries (`tests/e2e/data.setup.ts`). If the instance has other data, then the check fails with this reason, and the other tests do not run.
- The e2e tests get the credentials of the Basic authentication of the instance from the environment variables `MEDIA_E2E_BASIC_USER` and `MEDIA_E2E_BASIC_PASS`. Without the two variables, the tests expect an instance that answers without authentication. The dev server has no Basic authentication, so only a run against the production image checks the authentication ([development.md](development.md)).
- The e2e tests run one at a time, because the instance has one set of data. Playwright does not retry a failed test.
- After a test opens a page, the test waits for the attribute `data-hydrated` of the `html` element before the test clicks an element (`openScreen` in `tests/e2e/_screen.ts`). A click before the hydration reaches only the HTML of the server, and the scripts of the page do not handle the click. The test also waits until the `main` element is not busy, because the first response of a view has no result ([search.md](search.md)). Do not wait for `networkidle`.
- After an operation that changes the result of a view, a test reads the page again until the page has the expected value: an assertion of Playwright on a locator, or `expect.poll` for a helper that reads the page. The controls of a view show the state of the next URL before the result arrives, and the URL changes a short time before the table shows the rows of the URL. Therefore, a test that reads the page one time passes against a fast instance, and fails against a slow instance.
