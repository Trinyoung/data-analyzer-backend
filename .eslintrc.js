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
  ignorePatterns: ['.eslintrc.js'],
  rules: {
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
  },
};
