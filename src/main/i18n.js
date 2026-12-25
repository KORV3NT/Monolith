'use strict';
// Langue courante du processus principal, et textes transmis à l'interface.
const fs = require('node:fs');
const path = require('node:path');
const { LANGUAGES, createTranslator } = require('../ui/i18n');

const DIR = path.join(__dirname, '..', 'locales');
const load = (lang) => JSON.parse(fs.readFileSync(path.join(DIR, `${lang}.json`), 'utf8'));
const english = load('en');

let current = { lang: 'en', words: english };
let translate = createTranslator('en', english, english);

function setLanguage(lang) {
  const safe = LANGUAGES[lang] ? lang : 'en';
  current = { lang: safe, words: safe === 'en' ? english : load(safe) };
  translate = createTranslator(safe, current.words, english);
}

module.exports = {
  LANGUAGES,
  setLanguage,
  t: (key, vars) => translate(key, vars),
  strings: () => ({ ...current, english }),
};
