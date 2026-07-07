/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^\\./user\\.service\\.js$': '<rootDir>/src/services/user.service.ts',
    '^\\./token\\.service\\.js$': '<rootDir>/src/services/token.service.ts',
    '^\\./mail\\.service\\.js$': '<rootDir>/src/services/mail.service.ts',
    '^\\.\\./config/env\\.js$': '<rootDir>/src/config/env.ts',
    '^\\.\\./repository/user\\.repository\\.js$': '<rootDir>/src/repository/user.repository.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        useESM: true,
        tsconfig: 'tsconfig.json',
      },
    ],
  },
};
