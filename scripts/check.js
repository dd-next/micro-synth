/* Dependency-free static checks for the micro synth site. */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
let failures = 0;
const fail = message => { failures += 1; console.error(`  ✗ ${message}`); };
const pass = message => console.log(`  ✓ ${message}`);

function projectPath(asset) {
  return path.join(ROOT, asset.replace(/^\.\//, ''));
}

const html = read('index.html');
const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
  .map(match => match[1])
  .filter(asset => !asset.startsWith('#') && !/^(?:https?:|mailto:|data:)/.test(asset));

for (const asset of references) {
  if (!fs.existsSync(projectPath(asset))) fail(`index.html references missing asset: ${asset}`);
}
if (!failures) pass(`all ${references.length} local HTML assets resolve`);

const scripts = [...html.matchAll(/<script\s+src=["']([^"']+)["']/g)].map(match => match[1]);
if (!scripts.length) fail('index.html has no JavaScript entry point');
for (const script of scripts) {
  if (!script.endsWith('.js')) fail(`unexpected non-JavaScript script path: ${script}`);
}

const manifest = JSON.parse(read('public/manifest.webmanifest'));
for (const icon of manifest.icons || []) {
  if (!fs.existsSync(projectPath(`public/${icon.src}`))) fail(`manifest icon is missing: ${icon.src}`);
}
if (!failures) pass('manifest JSON and icons are valid');

const javascriptFiles = [
  ...scripts.filter(script => script.startsWith('src/')),
  'scripts/check.js'
];
for (const file of javascriptFiles) {
  try {
    execFileSync(process.execPath, ['--check', projectPath(file)], { stdio: 'pipe' });
  } catch (error) {
    fail(`syntax check failed for ${file}: ${String(error.stderr || error.message).trim()}`);
  }
}
if (!failures) pass(`node --check passed for ${javascriptFiles.length} JavaScript files`);

const source = read('src/main.js');
const styles = read('src/styles.css');
const visibleSource = `${source}\n${html}\n${styles}`;
const topLevelNames = new Map();
for (const match of source.matchAll(/^ {2}(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) {
  const name = match[1];
  topLevelNames.set(name, (topLevelNames.get(name) || 0) + 1);
}
const duplicateNames = [...topLevelNames.entries()].filter(([, count]) => count > 1).map(([name]) => name);
if (duplicateNames.length) fail(`duplicate declaration names found: ${duplicateNames.join(', ')}`);
else pass('no duplicate declaration names detected in the single runtime source');

for (const required of [
  'START AUDIO', 'KeyboardEvent', 'pointerdown', 'pointercancel', 'visibilitychange',
  'voiceBus', 'createDynamicsCompressor', 'PIANO_CODES', 'pianoKeyboard', 'setKeyboardView', '100dvh',
  'Arpeggiator', 'arpPattern', 'delayFeedback', 'createConvolver', 'createImpulse',
  'MasterRecorder', 'encodeWav', 'RIFF', 'EXPORT WAV', 'recordStatus'
]) {
  if (!visibleSource.includes(required)) fail(`project is missing expected runtime marker: ${required}`);
}
if (!failures) pass('keyboard, touch, lifecycle and audio markers are present');

// Sticker design: four themes picked by src/theme.js, one DOM for desktop and phone.
const themeSource = read('src/theme.js');
const css = read('src/styles.css');
for (const theme of ['blueprint', 'petrol', 'plum']) {
  if (!css.includes(`:root[data-theme="${theme}"]`)) fail(`styles.css is missing the ${theme} theme block`);
}
if (!/const THEMES = \['sticker', 'blueprint', 'petrol', 'plum'\]/.test(themeSource)) fail('theme.js must list sticker, blueprint, petrol and plum, sticker first');
if (!themeSource.includes('themechange') || !source.includes('themechange')) fail('theme changes must fire and handle themechange');
const headEnd = html.indexOf('</head>');
if (html.indexOf('src/theme.js') < 0 || html.indexOf('src/theme.js') > headEnd || html.indexOf('src/theme.js') < html.indexOf('src/styles.css')) fail('src/theme.js must load in <head>, after the stylesheet');
for (const id of ['themeButton', 'tab-ARP', 'tab-REC', 'page-ARP', 'page-REC']) {
  if (!html.includes(`id="${id}"`)) fail(`index.html is missing #${id}`);
}
for (const marker of ['PHONE_ONLY_PAGES', 'paintRange', 'dataset.page = page']) {
  if (!source.includes(marker)) fail(`main.js is missing design marker: ${marker}`);
}
if (!css.includes('@media (max-width:859.98px)') || !css.includes('display:contents')) fail('styles.css is missing the phone layout');
if (/rgba\(169,243,211/.test(source)) fail('the spectrum must take its colours from the theme');
if (!failures) pass('four themes, theme switch and phone pages are wired');

const presetBlock = source.match(/const PRESETS = \{([\s\S]*?)\n  \};\n\n  const DEFAULT_ARP/);
const presetNames = presetBlock
  ? [...presetBlock[1].matchAll(/^    (?:(?:'([^']+)')|([A-Z]+)):/gm)].map(match => match[1] || match[2])
  : [];
const selectNames = [...html.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]);
const wiredFactoryPresets = presetNames.filter(name => selectNames.includes(name));
if (wiredFactoryPresets.length < 12) fail(`expected at least 12 factory presets, found ${wiredFactoryPresets.length}`);
else pass(`${wiredFactoryPresets.length} factory presets are wired to the selector`);

if (failures) {
  console.error(`\n${failures} static check${failures === 1 ? '' : 's'} failed.`);
  process.exit(1);
}
console.log('\nall static checks passed.');
