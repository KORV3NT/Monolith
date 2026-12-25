'use strict';
// Vérifie que chaque texte du code est traduit dans toutes les langues, sans oubli ni reste.
// node scripts/check-locales.js [--list]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'src');
const { LANGUAGES } = require('../src/ui/i18n');
const GENRES = require('./genres.json');

// Textes passés à t('…'), attributs de la page, notes de jeux et genres venus de GOG
function usedKeys() {
  const keys = new Set(GENRES);
  for (const dir of ['ui', 'main']) {
    for (const file of fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.js'))) {
      const code = fs.readFileSync(path.join(ROOT, dir, file), 'utf8');
      for (const m of code.matchAll(/\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g))
        keys.add((m[1] ?? m[2]).replace(/\\(['"])/g, '$1'));
      for (const m of code.matchAll(/\bnote\s*[:=]\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1]);
    }
  }
  const html = fs.readFileSync(path.join(ROOT, 'ui', 'index.html'), 'utf8');
  for (const m of html.matchAll(/\b(?:title|aria-label|placeholder)="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-text>([^<]+)</g)) keys.add(m[1]);
  return keys;
}

const placeholders = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();

function problems() {
  const keys = usedKeys();
  const out = [];
  for (const lang of Object.keys(LANGUAGES)) {
    const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', `${lang}.json`), 'utf8'));
    const { locale } = LANGUAGES[lang];
    const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories.filter((c) => c !== 'many' || lang === 'ru');
    for (const key of keys) {
      const text = words[key];
      if (text === undefined) {
        if (lang !== 'en') out.push(`${lang} : manque « ${key} »`);
        continue;
      }
      const forms = typeof text === 'object' ? text : { other: text };
      if (typeof text === 'object') for (const c of categories) if (!forms[c]) out.push(`${lang} : forme « ${c} » absente pour « ${key} »`);
      for (const [form, value] of Object.entries(forms)) {
        if (form !== 'one' && placeholders(value).replace('{mm}', '{m}') !== placeholders(key))
          out.push(`${lang} : variables différentes dans « ${key} »`);
      }
    }
    for (const key of Object.keys(words)) if (!keys.has(key)) out.push(`${lang} : « ${key} » n'est plus utilisé`);
  }
  return out;
}

module.exports = { usedKeys, problems };

if (require.main === module) {
  if (process.argv.includes('--list')) console.log([...usedKeys()].join('\n'));
  else {
    const list = problems();
    console.log(list.join('\n') || 'Toutes les langues sont complètes.');
    process.exit(list.length ? 1 : 0);
  }
}
