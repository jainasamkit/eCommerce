/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^\\./cart\\.service\\.js$': '<rootDir>/src/services/cart.service.ts',
    '^\\.\\./clients/product\\.client\\.js$': '<rootDir>/src/clients/product.client.ts',
    '^\\.\\./repository/cart\\.repository\\.js$': '<rootDir>/src/repository/cart.repository.ts',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.json' }],
  },
};
