const path = require('path');
const projectPath = path.resolve(__dirname, 'tsconfig.eslint.json');
const normalizedProjectPath = projectPath.split(path.sep).join('/');
const normalizedRootDir = __dirname.split(path.sep).join('/');

module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: normalizedProjectPath,
    tsconfigRootDir: normalizedRootDir,
    sourceType: 'module',
    ecmaVersion: 2020,
  },
  plugins: ['@typescript-eslint/eslint-plugin'],
  extends: [
    'plugin:@typescript-eslint/recommended',
    'plugin:prettier/recommended',
  ],
  root: true,
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: ['.eslintrc.js', 'dist/', 'node_modules/'],
  rules: {
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-unused-vars': [
      'warn',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
    ],
    '@typescript-eslint/no-empty-function': 'warn',
    'no-console': ['warn', { allow: ['warn', 'error', 'log'] }],
    'prefer-const': 'warn',
    'no-var': 'error',
    'no-duplicate-imports': 'warn',
  },
};
