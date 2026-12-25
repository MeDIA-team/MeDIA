import { Module } from '@nuxt/types'
import { NuxtConfig } from '@nuxt/types/config'
import colors from 'vuetify/es5/util/colors'
import { isAllowedApiRequest, rejectApiRequest } from './server/apiGuard'

const apiNotFoundModule: Module = function () {
  this.addServerMiddleware({ prefix: false, handler: rejectApiRequest })
}

const config: NuxtConfig = {
  target: 'server',
  ssr: false,
  head: {
    title: 'MeDIA',
    htmlAttrs: {
      lang: 'en',
    },
    meta: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      {
        hid: 'description',
        name: 'description',
        content: process.env.npm_package_description || '',
      },
    ],
    link: [{ rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }],
  },
  loading: { color: colors.blue.darken2 },
  css: ['~/assets/fonts.css'],
  plugins: [
    '~/plugins/vuetify.ts',
    '~/plugins/vuetifyColors.ts',
    '~/plugins/dataConfig.ts',
  ],
  components: true,
  buildModules: ['@nuxt/typescript-build', '@nuxtjs/vuetify'],
  // The server middlewares run in the order of the modules. Basic auth is first, so that
  // the proxy to Elasticsearch does not respond to a request without credentials.
  // apiNotFoundModule is after the proxy, so that it receives only the requests that the
  // proxy did not forward.
  modules: [
    'nuxt-basic-auth-module',
    '@nuxtjs/axios',
    '@nuxtjs/proxy',
    apiNotFoundModule,
    'nuxt-clipboard2',
  ],
  // The pages call /api/ on their own origin, so the browser adds the credentials of
  // Basic auth. A header that is set here is fixed when the image is built.
  axios: {
    browserBaseURL: process.env.BROWSER_BASE_URL || undefined,
    proxy: process.env.BROWSER_BASE_URL !== '',
  },
  proxy: [
    [
      isAllowedApiRequest,
      {
        target: process.env.ES_URL || 'http://db:9200',
        pathRewrite: {
          '^/api/': '/',
        },
        // A WebSocket upgrade does not pass through the Basic auth middleware.
        ws: false,
      },
    ],
  ],
  vuetify: {
    theme: {
      themes: {
        light: {
          primary: colors.blue.darken3,
          secondary: colors.pink.darken3,
          info: colors.grey.darken4,
        },
      },
    },
    defaultAssets: false,
  },
  basic: {
    name: process.env.BASIC_AUTH_USER || 'media',
    pass: process.env.BASIC_AUTH_PASS || 'pass',
    enabled: process.env.BASIC_ENABLED === 'true',
  },
  srcDir: './src/',
  server: {
    host: process.env.NUXT_HOST || '0.0.0.0',
    port: process.env.NUXT_PORT || 8080,
  },
}

export default config
