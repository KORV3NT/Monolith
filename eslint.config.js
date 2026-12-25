'use strict';
const fs = require('node:fs');
const path = require('node:path');
const js = require('@eslint/js');
const globals = require('globals');

// Les fichiers de l'interface sont des scripts de page qui se partagent leurs déclarations de premier niveau.
const UI = path.join(__dirname, 'src', 'ui');
const shared = {};
for (const file of fs.readdirSync(UI).filter((f) => f.endsWith('.js'))) {
  for (const [, name] of fs.readFileSync(path.join(UI, file), 'utf8').matchAll(/^(?:const|let|function|async function) (\w+|\$+)/gm))
    shared[name] = 'writable';
}

module.exports = [
  { ignores: ['dist/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: globals.node },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['src/ui/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...shared } },
    rules: { 'no-redeclare': 'off', 'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }] },
  },
];
