module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }],
  },
  moduleNameMapper: {
    '^expo/virtual/env$': '<rootDir>/__tests__/helpers/expoEnvMock.js',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
