import { IncomingMessage, ServerResponse } from 'http'

// The requests that the pages send to Elasticsearch through the proxy.
const ALLOWED_PATHS = [
  '/api/config/_search',
  '/api/data/_search',
  '/api/data/_mapping',
  '/api/sample/_search',
  '/api/sample/_count',
  '/api/patient/_search',
  '/api/patient/_count',
]

// The query parameters that the pages send.
const ALLOWED_QUERY_KEYS = ['source', 'source_content_type']

interface ProxiedRequest {
  method?: string
  url?: string
  originalUrl?: string
}

// The keys are compared as they are written in the request, without decoding.
// Elasticsearch also separates parameters with a semicolon, so a semicolon is refused.
const isAllowedQuery = (query: string): boolean => {
  if (query === '') {
    return true
  }
  if (query.includes(';')) {
    return false
  }
  return query
    .split('&')
    .every((pair) =>
      ALLOWED_QUERY_KEYS.some((key) => pair.startsWith(`${key}=`))
    )
}

// The filter of the proxy to Elasticsearch. The proxy forwards a request only if this
// function returns true. http-proxy-middleware passes the pathname of the request target.
export const isAllowedApiRequest = (
  pathname: string,
  req: ProxiedRequest
): boolean => {
  if (req.method !== 'GET') {
    return false
  }
  if (typeof pathname !== 'string' || !ALLOWED_PATHS.includes(pathname)) {
    return false
  }
  const target = req.originalUrl || req.url
  if (typeof target !== 'string') {
    return false
  }
  if (target === pathname) {
    return true
  }
  // The proxy forwards the request target, not the pathname, so the request target
  // must be the pathname followed by the query.
  if (!target.startsWith(`${pathname}?`)) {
    return false
  }
  return isAllowedQuery(target.slice(pathname.length + 1))
}

export const isApiPath = (target: string | undefined): boolean => {
  if (typeof target !== 'string') {
    return false
  }
  let pathname: string
  try {
    pathname = new URL(target, 'http://localhost').pathname
  } catch {
    return false
  }
  return pathname === '/api' || pathname.startsWith('/api/')
}

// Responds with 404 to a request under /api/ that the proxy did not forward. Without
// this middleware, the page renderer responds to such a request with the HTML of the app.
export const rejectApiRequest = (
  req: IncomingMessage & { originalUrl?: string },
  res: ServerResponse,
  next: () => void
): void => {
  if (isApiPath(req.originalUrl || req.url)) {
    res.statusCode = 404
    res.end()
    return
  }
  next()
}
