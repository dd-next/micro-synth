/* micro synth — colour themes.
   Sticker, the cream default, plus the three dark palettes that
   micro-sampler uses: blueprint, petrol and plum night. The stylesheet
   holds every colour; this file only picks which set applies, by setting
   data-theme on <html>.

   It is the one script in <head>, after the stylesheet, so the page never
   paints in the wrong theme first. The choice is remembered per device in
   localStorage, apart from the patch. Changing it fires `themechange`,
   also when another tab changed it. */

const THEMES = ['sticker', 'blueprint', 'petrol', 'plum'];
const THEME_NAMES = { sticker: 'sticker', blueprint: 'blueprint', petrol: 'petrol', plum: 'plum night' };
const THEME_KEY = 'micro-synth:theme';

function storedTheme() {
  try {
    const name = localStorage.getItem(THEME_KEY);
    return THEMES.includes(name) ? name : THEMES[0];
  } catch (error) { return THEMES[0]; }      // storage blocked: the default
}

function currentTheme() {
  const name = document.documentElement.dataset.theme;
  return THEMES.includes(name) ? name : THEMES[0];
}

/* The browser chrome around the page follows the case colour. */
function applyTheme(name) {
  document.documentElement.dataset.theme = name;
  const meta = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (meta && bg) meta.content = bg;
}

function setTheme(name) {
  if (!THEMES.includes(name)) name = THEMES[0];
  applyTheme(name);
  try { localStorage.setItem(THEME_KEY, name); } catch (error) { /* kept for this visit only */ }
  window.dispatchEvent(new Event('themechange'));
}

function nextTheme() {
  return THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
}

applyTheme(storedTheme());

window.addEventListener('storage', event => {
  if (event.key !== THEME_KEY) return;
  applyTheme(storedTheme());
  window.dispatchEvent(new Event('themechange'));
});

/* The one handle src/main.js and the tests use. */
window.microTheme = {
  list: THEMES.slice(),
  current: currentTheme,
  next: nextTheme,
  name: theme => THEME_NAMES[theme] || theme,
  set(theme) { setTheme(theme); return currentTheme(); }
};
