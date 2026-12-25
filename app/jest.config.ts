import { Config } from '@jest/types'

const config: Config.InitialOptions = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  // transform: {
  //   '^.+\\.ts$': 'ts-jest',
  //   '.*\\.(vue)$': 'vue-jest',
  // },
  moduleNameMapper: {
    '~/(.*)': '<rootDir>/$1',
    '@/(.*)': '<rootDir>/src/$1',
  },
  // The test files write the same files (tests/*.test.json and schema/), so they run
  // one at a time.
  maxWorkers: 1,
  collectCoverage: true,
  collectCoverageFrom: [
    '<rootDir>/src/**/*.vue',
    '<rootDir>/src/**/*.ts',
    '<rootDir>/command/**/*.ts',
    '<rootDir>/server/**/*.ts',
  ],
}

export default config
