'use strict';
// Langue de la page. Chargé avant tout le reste, pour que chaque texte soit traduit dès sa création.

const LANG = window.monolith.strings.lang;
const LOCALE = LANGUAGES[LANG].locale;
const t = createTranslator(LANG, window.monolith.strings.words, window.monolith.strings.english);

document.documentElement.lang = LOCALE;
// La page est écrite en anglais : on traduit ses quelques textes fixes.
for (const el of document.querySelectorAll('[title], [aria-label], [placeholder]')) {
  for (const name of ['title', 'aria-label', 'placeholder']) if (el.hasAttribute(name)) el.setAttribute(name, t(el.getAttribute(name)));
}
for (const el of document.querySelectorAll('[data-text]')) el.textContent = t(el.textContent);
if (resume.colors) document.querySelector('#busy p').textContent = t('Changing the language…');

// Changer de langue recharge la page aussitôt, puis rouvre l'endroit où on était.
async function changeLanguage(code) {
  if (code === LANG) return;
  await busy(t('Changing the language…'), async () => {
    const style = getComputedStyle(document.documentElement);
    const colors = Object.fromEntries(COLORS.map((k) => [k, style.getPropertyValue(k)]));
    const back = { step: setupOpen() ? ui.step : null, tab: $('#settings').open ? ui.tab : null, nav: ui.nav, colors };
    sessionStorage.setItem('resume', JSON.stringify(back));
    await flushSettings();
    await api.setLanguage(code);
    await pause(10000); // la page se recharge : l'attente continue dans la nouvelle
  });
}

function languageButtons() {
  return h(
    'div.languages',
    { role: 'group', 'aria-label': t('Language') },
    Object.entries(LANGUAGES).map(([code, { name, locale }]) =>
      h(
        'button',
        { 'data-key': `lang-${code}`, lang: locale, 'aria-pressed': String(code === LANG), onclick: () => changeLanguage(code) },
        name,
      ),
    ),
  );
}
