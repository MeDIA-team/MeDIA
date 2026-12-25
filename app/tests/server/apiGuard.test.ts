import url from 'url'
import { isAllowedApiRequest, isApiPath } from '~/server/apiGuard'

// Calls the filter in the same way as http-proxy-middleware, which takes the pathname
// from url.parse.
const isAllowed = (method: string | undefined, target: string): boolean =>
  // eslint-disable-next-line node/no-deprecated-api
  isAllowedApiRequest(url.parse(target).pathname as string, {
    method,
    url: target,
  })

const SOURCE = `source=${encodeURIComponent(
  JSON.stringify({ query: { match_all: {} } })
)}&source_content_type=application%2Fjson`

describe('isAllowedApiRequest', () => {
  test.each([
    `/api/config/_search?${SOURCE}`,
    `/api/data/_search?${SOURCE}`,
    '/api/data/_mapping',
    `/api/sample/_search?${SOURCE}`,
    `/api/sample/_count?${SOURCE}`,
    `/api/patient/_search?${SOURCE}`,
    `/api/patient/_count?${SOURCE}`,
    '/api/sample/_count',
    '/api/sample/_count?',
  ])('allows GET %s', (target) => {
    expect(isAllowed('GET', target)).toBe(true)
  })

  test.each(['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', 'get', ''])(
    'refuses the method %s on an allowed path',
    (method) => {
      expect(isAllowed(method, `/api/sample/_search?${SOURCE}`)).toBe(false)
    }
  )

  test('refuses a request without a method', () => {
    expect(isAllowed(undefined, '/api/sample/_count')).toBe(false)
  })

  test.each([
    '/api',
    '/api/',
    '/api/sample',
    '/api/sample/',
    '/api/sample/_search/',
    '/api/sample/_search/template',
    '/api/sample/_doc/1',
    '/api/sample/_mapping',
    '/api/sample/_delete_by_query',
    '/api/config/_count',
    '/api/scratch/_search',
    '/api/_search',
    '/api/_all/_search',
    '/api/_cat/indices',
    '/api/*/_search',
    '/api/sample,patient/_search',
    '/api/sample/../patient/_search',
    '/api/sample/%2e%2e/patient/_search',
    '/api/sample/_search%3Fscroll=1m',
    '/api/sample/_search;x',
    '/api//sample/_search',
    '//api/sample/_search',
    '/API/sample/_search',
    '/api/Sample/_search',
    '/apix/sample/_search',
    '/sample/_search',
    '/',
  ])('refuses GET %s', (target) => {
    expect(isAllowed('GET', target)).toBe(false)
  })

  test.each([
    'scroll=1m',
    'q=*',
    `${SOURCE}&scroll=1m`,
    `${SOURCE}&pretty`,
    `pretty&${SOURCE}`,
    'Source=%7B%7D',
    'sourc%65=%7B%7D',
    'source=%7B%7D;scroll=1m',
    'source=%7B%7D&',
  ])('refuses the query %s', (query) => {
    expect(isAllowed('GET', `/api/sample/_search?${query}`)).toBe(false)
  })

  test('refuses a request target that is not the pathname followed by the query', () => {
    expect(
      isAllowedApiRequest('/api/sample/_search', {
        method: 'GET',
        url: 'http://example.org/api/sample/_search',
      })
    ).toBe(false)
    expect(
      isAllowedApiRequest('/api/sample/_search', {
        method: 'GET',
        url: '/api/sample/_search#x',
      })
    ).toBe(false)
  })

  test('checks originalUrl when the request has one', () => {
    expect(
      isAllowedApiRequest('/api/sample/_count', {
        method: 'GET',
        originalUrl: '/api/sample/_count?scroll=1m',
        url: '/api/sample/_count',
      })
    ).toBe(false)
    expect(
      isAllowedApiRequest('/api/sample/_count', {
        method: 'GET',
        originalUrl: '/api/sample/_count',
        url: '/sample/_count',
      })
    ).toBe(true)
  })

  test('refuses a request without a pathname or a request target', () => {
    // url.parse returns null for the pathname of an empty string.
    expect(
      isAllowedApiRequest(null as unknown as string, { method: 'GET', url: '' })
    ).toBe(false)
    expect(isAllowedApiRequest('/api/sample/_count', { method: 'GET' })).toBe(
      false
    )
  })
})

describe('isApiPath', () => {
  test.each([
    '/api',
    '/api/',
    '/api/sample/_search',
    '/api/sample/_search?source=%7B%7D',
    '/api/_cat/indices',
    'http://example.org/api/sample/_search',
  ])('is true for %s', (target) => {
    expect(isApiPath(target)).toBe(true)
  })

  test.each(['/', '/sample', '/patient', '/apix', '/_nuxt/app.js', '/x/api/'])(
    'is false for %s',
    (target) => {
      expect(isApiPath(target)).toBe(false)
    }
  )

  test('is false for a request without a target', () => {
    expect(isApiPath(undefined)).toBe(false)
  })
})
