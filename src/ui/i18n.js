'use strict';
// Traductions. Le texte anglais sert de clé : un texte non traduit s'affiche donc en anglais, jamais vide.
// Partagé par l'interface (script de page) et par le processus principal (module).

const LANGUAGES = {
  en: { name: 'English', locale: 'en-US' },
  fr: { name: 'Français', locale: 'fr-FR' },
  es: { name: 'Español', locale: 'es-ES' },
  de: { name: 'Deutsch', locale: 'de-DE' },
  ru: { name: 'Русский', locale: 'ru-RU' },
  zh: { name: '简体中文', locale: 'zh-CN' },
};

// words : { clé: texte } ou { clé: { one, few, many, other } } pour accorder avec {n}
function createTranslator(lang, words, english) {
  const { locale } = LANGUAGES[lang];
  const plural = new Intl.PluralRules(locale);
  const number = new Intl.NumberFormat(locale);
  return (key, vars = {}) => {
    let text = words[key] ?? english[key] ?? key;
    if (typeof text === 'object') text = text[plural.select(vars.n)] ?? text.other;
    return text.replace(/\{(\w+)\}/g, (all, name) => {
      const value = vars[name];
      return value === undefined ? all : typeof value === 'number' ? number.format(value) : value;
    });
  };
}

if (typeof module !== 'undefined') module.exports = { LANGUAGES, createTranslator };
