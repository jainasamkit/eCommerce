/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^\\./order\\.service\\.js$': '<rootDir>/src/services/order.service.ts',
    '^\\./address\\.service\\.js$': '<rootDir>/src/services/address.service.ts',
    '^\\.\\./clients/product\\.client\\.js$': '<rootDir>/src/clients/product.client.ts',
    '^\\.\\./config/env\\.js$': '<rootDir>/src/config/env.ts',
    '^\\.\\./repository/address\\.repository\\.js$':
      '<rootDir>/src/repository/address.repository.ts',
    '^\\.\\./repository/order\\.repository\\.js$': '<rootDir>/src/repository/order.repository.ts',
    '^\\.\\./messaging/producers/order\\.producer\\.js$':
      '<rootDir>/src/messaging/producers/order.producer.ts',
    '^\\.\\./types/order\\.types\\.js$': '<rootDir>/src/types/order.types.ts',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.json' }],
  },
};
