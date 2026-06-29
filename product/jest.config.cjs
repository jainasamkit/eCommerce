/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^\\./product\\.service\\.js$': '<rootDir>/src/services/product.service.ts',
    '^\\./inventory\\.service\\.js$': '<rootDir>/src/services/inventory.service.ts',
    '^\\.\\./repository/product\\.repository\\.js$': '<rootDir>/src/repository/product.repository.ts',
    '^\\.\\./messaging/producers/inventory\\.producer\\.js$':
      '<rootDir>/src/messaging/producers/inventory.producer.ts',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { useESM: true, tsconfig: 'tsconfig.json' }],
  },
};
