import config from '~/nuxt.config'
import { isAllowedApiRequest } from '~/server/apiGuard'

describe('nuxt.config', () => {
  test('registers Basic auth before every module that adds a server middleware', () => {
    const modules = config.modules as unknown[]
    expect(modules[0]).toBe('nuxt-basic-auth-module')
  })

  test('forwards to Elasticsearch only the requests that the filter allows, and no WebSocket', () => {
    const proxy = config.proxy as unknown[]
    expect(Array.isArray(proxy)).toBe(true)
    expect(proxy).toHaveLength(1)
    const [filter, options] = proxy[0] as [unknown, { ws?: boolean }]
    expect(filter).toBe(isAllowedApiRequest)
    // A WebSocket upgrade does not pass through the Basic auth middleware.
    expect(options.ws).toBe(false)
  })

  test('does not put an Authorization header in the client bundle', () => {
    expect(JSON.stringify(config.axios)).not.toMatch(/authorization/i)
  })
})
