// Functional tests in a real Chrome: the page is served from this checkout
// and driven the way a person would, with the mouse, the keyboard and the
// window size. Run with: node --test tests/browser.test.cjs
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

let browser, origin;
const server = createServer((req, res) => {
  const url = req.url.split('?')[0];
  const file = url === '/' ? '/index.html' : url;
  if (!/^\/(index\.html|(src|public)\/[\w.-]+)$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const content = readFileSync(path.join(__dirname, '..', file));
    const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    res.end(content);
  } catch { res.writeHead(404).end(); }
});

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio',
      '--host-resolver-rules=MAP fonts.googleapis.com ~NOTFOUND, MAP fonts.gstatic.com ~NOTFOUND']
  });
});
after(async () => {
  await browser?.close();
  server.close();
});

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function synth(t, { init, viewport = DESKTOP } = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const errors = [];
  ctx.on('weberror', e => errors.push(e.error().message));
  t.after(async () => {
    await ctx.close();
    assert.deepEqual(errors, []);
  });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  await page.goto(origin);
  await page.waitForFunction(() => window.microSynth);
  return page;
}

const state = page => page.evaluate(() => window.microSynth.getState());
const text = (page, selector) => page.locator(selector).textContent();

async function startAudio(page) {
  await page.click('#audioStart');
  await page.waitForFunction(() => document.getElementById('audioStart').textContent === 'AUDIO READY');
}

async function pressPad(page, index) {
  const box = await page.locator(`.key[data-index="${index}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

test('pads and the computer keyboard play notes and the display follows', async t => {
  const page = await synth(t);
  await pressPad(page, 0);
  await page.mouse.up();
  assert.equal(await text(page, '#statusText'), 'Tap START AUDIO before playing');
  assert.equal((await state(page)).heldNotes, 0);

  await startAudio(page);
  await pressPad(page, 0);
  await page.waitForFunction(() => window.microSynth.getState().voices > 0);
  assert.equal(await page.locator('.key[data-index="0"]').getAttribute('class'), 'key is-active');
  assert.equal(await text(page, '#noteReadout'), 'C3');
  assert.equal((await state(page)).heldNotes, 1);
  await page.mouse.up();
  assert.equal((await state(page)).heldNotes, 0);
  assert.equal(await page.locator('.key[data-index="0"]').getAttribute('class'), 'key');

  await page.keyboard.down('q');                    // fifth pad, E3
  assert.equal(await text(page, '#noteReadout'), 'E3');
  assert.match(await page.locator('.key[data-index="4"]').getAttribute('class'), /is-active/);
  await page.keyboard.up('q');
  assert.equal((await state(page)).heldNotes, 0);

  await page.keyboard.press('=');
  assert.equal((await state(page)).octave, 4);
  assert.equal(await text(page, '#octaveReadout'), 'OCT 4');
  assert.equal(await text(page, '.key[data-index="0"] .key-note'), 'C4');

  await page.keyboard.down('1');
  await page.keyboard.down('2');
  assert.equal((await state(page)).heldNotes, 2);
  await page.keyboard.press('Escape');
  assert.equal((await state(page)).heldNotes, 0);
  await page.keyboard.up('1');
  await page.keyboard.up('2');
});

test('on a computer the arpeggiator and recorder stay on screen and the tabs switch pages', async t => {
  const page = await synth(t);
  for (const id of ['#page-ARP', '#page-REC', '#arpBpm', '#recordButton', '#scope']) {
    assert.equal(await page.locator(id).isVisible(), true, `${id} is visible`);
  }
  for (const id of ['#tab-ARP', '#tab-REC']) assert.equal(await page.locator(id).isVisible(), false, `${id} is hidden`);
  assert.equal(await text(page, '#pageTitle'), 'OSCILLATORS');

  for (const [tab, title] of [['FILTER', 'FILTER'], ['ENV', 'ENVELOPES'], ['LFO', 'LFO'], ['FX', 'EFFECTS'], ['OSC', 'OSCILLATORS']]) {
    await page.click(`#tab-${tab}`);
    assert.equal(await text(page, '#pageTitle'), title);
    assert.equal(await page.locator(`#page-${tab}`).isVisible(), true);
    assert.equal(await page.locator(`#tab-${tab}`).getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('[data-page-panel]:visible').count(), 1);
  }
  // ENV shows the long labels on a computer
  await page.click('#tab-ENV');
  assert.equal(await page.locator('#page-ENV .label-long').first().isVisible(), true);
  assert.equal(await page.locator('#page-ENV .label-short').first().isVisible(), false);

  // the phone-only pages fall back to OSC here
  await page.evaluate(() => window.microSynth.setPage('REC'));
  assert.equal((await state(page)).page, 'OSC');
  assert.equal(await page.locator('#page-ARP').isVisible(), true);

  for (const viewport of [DESKTOP, { width: 1280, height: 800 }, { width: 1024, height: 700 }, { width: 900, height: 640 }]) {
    await page.setViewportSize(viewport);
    assert.equal(await noOverflow(page), 0, `${viewport.width}x${viewport.height} has no sideways scroll`);
    const fits = await page.evaluate(() => [...document.querySelectorAll('.key, .page-tab:not(.phone-tab), #recordButton, #exportButton, #arpGate')]
      .every(el => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.right <= innerWidth && r.left >= 0; }));
    assert.ok(fits, `${viewport.width}x${viewport.height} keeps controls on screen`);
  }
  // the scope makes room for the readout on a narrower computer screen
  assert.equal(await page.locator('#scope').isVisible(), false);
});

test('on a phone ARP and REC are pages next to OSC…FX and everything fits', async t => {
  const page = await synth(t, { viewport: PHONE });
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.page-tab')].map(el => {
    const r = el.getBoundingClientRect(); return { page: el.dataset.page, top: el.offsetTop, visible: r.width > 0 && r.right <= innerWidth };   // offsetTop ignores the pressed tab's shift
  }));
  assert.deepEqual(tabs.map(tab => tab.page), ['OSC', 'FILTER', 'ENV', 'LFO', 'FX', 'ARP', 'REC']);
  assert.ok(tabs.every(tab => tab.visible && tab.top === tabs[0].top), 'seven tabs on one row');
  assert.equal(await page.locator('#page-ARP').isVisible(), false);
  assert.equal(await page.locator('#page-REC').isVisible(), false);
  assert.equal(await page.locator('#scope').isVisible(), false);
  assert.equal(await page.locator('.key-num').first().isVisible(), true);
  assert.equal(await page.locator('.key-glyph').first().isVisible(), false);

  await page.click('#tab-ARP');
  assert.equal((await state(page)).page, 'ARP');
  assert.equal(await page.locator('#page-ARP').isVisible(), true);
  assert.equal(await page.locator('#page-OSC').isVisible(), false);
  assert.equal(await text(page, '#pageTitle'), 'ARPEGGIATOR');
  await page.click('#arpToggle');
  assert.equal((await state(page)).arp.enabled, true);
  assert.match(await text(page, '#arpToggle'), /ON/);
  await page.selectOption('#arpPattern', 'DOWN');
  assert.equal((await state(page)).arp.pattern, 'DOWN');

  await page.click('#tab-REC');
  assert.equal(await page.locator('#page-REC').isVisible(), true);
  assert.equal(await page.locator('#page-ARP').isVisible(), false);
  assert.equal(await page.locator('#exportButton').isVisible(), true);

  await page.click('#tab-ENV');
  assert.equal(await page.locator('#page-ENV .label-short').first().isVisible(), true);
  assert.equal(await page.locator('#page-ENV .label-long').first().isVisible(), false);

  // back on a computer the phone page closes and both panels return
  await page.click('#tab-REC');
  await page.setViewportSize(DESKTOP);
  await page.waitForFunction(() => window.microSynth.getState().page === 'OSC');
  assert.equal(await page.locator('#page-OSC').isVisible(), true);
  assert.equal(await page.locator('#page-REC').isVisible(), true);
  assert.equal(await page.locator('#page-ARP').isVisible(), true);

  for (const [width, height] of [[375, 667], [390, 844], [393, 852], [430, 932], [320, 640]]) {
    await page.setViewportSize({ width, height });
    for (const tab of ['OSC', 'FX', 'ARP', 'REC']) {
      await page.click(`#tab-${tab}`);
      assert.equal(await noOverflow(page), 0, `${width}x${height} ${tab} has no sideways scroll`);
      const metrics = await page.evaluate(() => {
        const inside = el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height > 0; };
        const visible = [...document.querySelectorAll('input, select, .key, .page-tab, .patch-actions button, .recorder-actions button, #arpToggle, #audioStart, #themeButton')]
          .filter(el => el.offsetParent !== null);
        return {
          inside: visible.every(inside),
          scrollY: document.documentElement.scrollHeight - innerHeight,
          keyHeight: Math.min(...[...document.querySelectorAll('.key')].map(el => el.getBoundingClientRect().height))
        };
      });
      assert.ok(metrics.inside, `${width}x${height} ${tab} keeps every control on screen`);
      if (height >= 667) assert.ok(metrics.scrollY <= 0, `${width}x${height} ${tab} fits without scrolling (${metrics.scrollY})`);
      assert.ok(metrics.keyHeight >= 30, `${width}x${height} pads are tall enough (${metrics.keyHeight})`);
    }
  }
});

const THEME_LOOK = {
  sticker: ['sticker', 'rgb(239, 233, 220)', '#efe9dc'],
  blueprint: ['blueprint', 'rgb(29, 40, 54)', '#1d2836'],
  petrol: ['petrol', 'rgb(22, 39, 43)', '#16272b'],
  plum: ['plum night', 'rgb(36, 29, 53)', '#241d35']
};
const themeLook = page => page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  look: [document.getElementById('themeName').textContent,
    getComputedStyle(document.documentElement).backgroundColor,
    document.querySelector('meta[name="theme-color"]').content]
}));

test('the theme button cycles four themes and the choice is remembered', async t => {
  const page = await synth(t);
  assert.deepEqual(await themeLook(page), { theme: 'sticker', look: THEME_LOOK.sticker });
  for (const name of ['blueprint', 'petrol', 'plum', 'sticker']) {
    await page.click('#themeButton');
    assert.deepEqual(await themeLook(page), { theme: name, look: THEME_LOOK[name] });
    assert.equal(await text(page, '#statusText'), `Theme: ${THEME_LOOK[name][0]}`);
    assert.equal(await page.locator('#themeButton').getAttribute('aria-label'), `Colour theme: ${THEME_LOOK[name][0]}. Change theme`);
  }
  await page.click('#themeButton');
  await page.click('#themeButton');                 // petrol
  await page.reload();
  await page.waitForFunction(() => window.microSynth);
  assert.deepEqual(await themeLook(page), { theme: 'petrol', look: THEME_LOOK.petrol });
  assert.equal(await page.evaluate(() => localStorage.getItem('micro-synth:theme')), 'petrol');
  // the theme is kept apart from the patch
  assert.equal(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('micro-synth:v1') || '{}')).includes('petrol')), false);

  // on a phone the button is a swatch and still works
  await page.setViewportSize(PHONE);
  assert.equal(await page.locator('#themeName').isVisible(), false);
  await page.click('#themeButton');
  assert.equal((await themeLook(page)).theme, 'plum');
});

test('an unknown or unreadable stored theme falls back to sticker, and other tabs follow', async t => {
  const odd = await synth(t, { init: () => localStorage.setItem('micro-synth:theme', 'neon') });
  assert.equal((await themeLook(odd)).theme, 'sticker');

  const blocked = await synth(t, {
    init: () => {
      Storage.prototype.getItem = () => { throw new DOMException('denied', 'SecurityError'); };
      Storage.prototype.setItem = () => { throw new DOMException('denied', 'SecurityError'); };
    }
  });
  assert.deepEqual((await themeLook(blocked)).look, THEME_LOOK.sticker);
  await blocked.click('#themeButton');               // still switches, for this visit
  assert.deepEqual((await themeLook(blocked)).look, THEME_LOOK.blueprint);

  const a = await synth(t);
  const b = await a.context().newPage();
  await b.goto(origin);
  await b.waitForFunction(() => window.microSynth);
  await a.click('#themeButton');
  await b.waitForFunction(() => document.documentElement.dataset.theme === 'blueprint');
  assert.deepEqual((await themeLook(b)).look, THEME_LOOK.blueprint);
});

test('the spectrum draws in the colours of the theme', async t => {
  const page = await synth(t, {
    init: () => {
      window.scopeStrokes = [];
      const stroke = CanvasRenderingContext2D.prototype.stroke;
      CanvasRenderingContext2D.prototype.stroke = function (...args) {
        if (this.canvas.id === 'scope') window.scopeStrokes.push(this.strokeStyle);
        return stroke.apply(this, args);
      };
    }
  });
  const lastStroke = expected => page.waitForFunction(value => window.scopeStrokes.at(-1) === value, expected);
  await lastStroke('#7ea866');                       // sticker --lcd-off
  await page.click('#themeButton');
  await lastStroke('#506b7c');                       // blueprint
  await page.click('#themeButton');
  await lastStroke('#60714e');                       // petrol
});

test('every theme keeps text readable on its fills', async t => {
  const page = await synth(t);
  await page.evaluate(() => {
    document.querySelector('.key[data-index="3"]').classList.add('is-active');
    document.getElementById('arpToggle').classList.add('is-active');
    document.getElementById('exportButton').disabled = false;
  });
  for (const name of ['sticker', 'blueprint', 'petrol', 'plum']) {
    const ratios = await page.evaluate(() => {
      const rgb = c => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const lum = c => {
        const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const pairs = {
        eyebrow: ['.eyebrow', '.eyebrow'], start: ['#audioStart', '#audioStart'], tab: ['.page-tab.is-active', '.page-tab.is-active'],
        pageTitle: ['#pageTitle', '#pageTitle'], random: ['#randomButton', '#randomButton'], rec: ['#recordButton', '#recordButton'],
        export: ['#exportButton', '#exportButton'], arp: ['#arpToggle', '#arpToggle'], bpm: ['#arpBpmValue', '#arpBpmValue'],
        pad: ['.key .key-glyph', '.key'], padNote: ['.key .key-note', '.key'], activePad: ['.key.is-active .key-note', '.key.is-active'],
        lcd: ['#presetReadout', '.display'], note: ['#noteReadout', '.display'], lcdTag: ['.display-mode', '.display-mode'],
        slider: ['.range-control label', '.control-card'], view: ['#padsViewButton', '#padsViewButton']
      };
      const out = {};
      for (const [k, [textSel, fillSel]] of Object.entries(pairs)) {
        const tx = document.querySelector(textSel), bg = document.querySelector(fillSel);
        out[k] = +ratio(getComputedStyle(tx).color, getComputedStyle(bg).backgroundColor).toFixed(2);
      }
      return out;
    });
    for (const [k, r] of Object.entries(ratios)) assert.ok(r >= 3, `${name}: ${k} has contrast ${r}`);
    await page.click('#themeButton');
  }
});

test('presets, sliders, save, reset and mute work and survive a reload', async t => {
  const page = await synth(t);
  const fill = id => page.evaluate(id => Number(document.getElementById(id).style.getPropertyValue('--p')), id);
  assert.equal((await state(page)).currentPreset, 'FAT BASS');

  await page.selectOption('#presetSelect', 'JUNO PAD');
  let s = await state(page);
  assert.equal(s.currentPreset, 'JUNO PAD');
  assert.equal(await text(page, '#presetReadout'), 'JUNO PAD');
  assert.equal(Number(await page.inputValue('#filter-cutoff')), s.patch.filter.cutoff);
  assert.ok(Math.abs(await fill('filter-cutoff') - s.patch.filter.cutoff) < 1e-9, 'the cutoff track is filled to its value');

  await page.click('#tab-FILTER');
  const slider = await page.locator('#filter-resonance').boundingBox();
  await page.mouse.click(slider.x + slider.width * 0.9, slider.y + slider.height / 2);
  s = await state(page);
  assert.equal(s.currentPreset, 'CUSTOM');
  assert.ok(s.patch.filter.resonance > 0.75, `resonance follows the click (${s.patch.filter.resonance})`);
  assert.ok(Math.abs(await fill('filter-resonance') - s.patch.filter.resonance) < 1e-9);
  assert.equal(await text(page, '#filter-resonanceValue'), `${Math.round(s.patch.filter.resonance * 100)}%`);
  const resonance = s.patch.filter.resonance;

  await page.click('#saveButton');
  await page.click('#muteButton');
  assert.equal((await state(page)).patch.fx.muted, true);
  assert.equal(await text(page, '#muteButton'), 'UNMUTE');
  assert.equal(await page.locator('#muteButton').getAttribute('aria-pressed'), 'true');

  await page.reload();
  await page.waitForFunction(() => window.microSynth);
  s = await state(page);
  assert.equal(s.currentPreset, 'CUSTOM');
  assert.equal(s.patch.filter.resonance, resonance);
  assert.equal(s.patch.fx.muted, true);
  assert.ok(Math.abs(await fill('filter-resonance') - resonance) < 1e-9, 'the fill is painted after a reload');

  await page.click('#resetButton');
  assert.equal((await state(page)).currentPreset, 'FAT BASS');
  await page.click('#randomButton');
  assert.equal((await state(page)).currentPreset, 'CUSTOM');
  assert.ok((await page.evaluate(() => [...document.querySelectorAll('[data-param]')]
    .every(el => el.style.getPropertyValue('--p') !== ''))), 'every slider is painted');
});

test('the piano view plays two octaves from the keyboard and is remembered', async t => {
  const page = await synth(t);
  await page.click('#pianoViewButton');
  assert.equal((await state(page)).keyboardView, 'piano');
  assert.equal(await page.locator('#pianoKeyboard').isVisible(), true);
  assert.equal(await page.locator('#keyboardGrid').isVisible(), false);
  assert.equal(await text(page, '#keyboardEyebrow'), 'two octaves');
  assert.equal(await page.locator('.piano-key.white').count(), 14);
  assert.equal(await page.locator('.piano-key.black').count(), 10);
  const layout = await page.evaluate(() => {
    const board = document.getElementById('pianoKeyboard').getBoundingClientRect();
    const whites = [...document.querySelectorAll('.piano-key.white')].map(el => el.getBoundingClientRect());
    const blacks = [...document.querySelectorAll('.piano-key.black')].map(el => el.getBoundingClientRect());
    return {
      blacksInside: blacks.every(r => r.left >= board.left && r.right <= board.right && r.height < whites[0].height),
      blacksNarrower: blacks.every(r => r.width < whites[0].width)
    };
  });
  assert.deepEqual(layout, { blacksInside: true, blacksNarrower: true });

  await startAudio(page);
  await page.keyboard.down('z');
  assert.equal(await text(page, '#noteReadout'), 'C3');
  assert.match(await page.locator('.piano-key[data-note-offset="0"]').getAttribute('class'), /is-active/);
  await page.keyboard.up('z');
  assert.equal((await state(page)).heldNotes, 0);

  await page.reload();
  await page.waitForFunction(() => window.microSynth);
  assert.equal((await state(page)).keyboardView, 'piano');
  assert.equal(await page.locator('#pianoKeyboard').isVisible(), true);
});

test('the arpeggiator steps through held notes', async t => {
  const page = await synth(t, {
    init: () => window.addEventListener('DOMContentLoaded', () => {
      window.seenNotes = new Set();
      new MutationObserver(() => window.seenNotes.add(document.getElementById('noteReadout').textContent))
        .observe(document.getElementById('noteReadout'), { childList: true, characterData: true, subtree: true });
    })
  });
  await startAudio(page);
  await page.click('#arpToggle');
  await page.selectOption('#arpOctaves', '2');
  await page.keyboard.down('1');
  await page.waitForFunction(() => window.seenNotes.size >= 2);
  await page.keyboard.up('1');
  await page.click('#arpToggle');
  assert.equal((await state(page)).arp.enabled, false);
});

test('the recorder captures the master and exports a WAV file', async t => {
  const page = await synth(t);
  await startAudio(page);
  await page.click('#recordButton');
  await page.waitForFunction(() => window.microSynth.getState().recorder.recording);
  assert.equal(await page.locator('#recordStatus').getAttribute('data-state'), 'recording');
  await page.evaluate(() => window.microSynth.noteOn(0, 'test:rec'));
  await page.waitForTimeout(700);
  await page.evaluate(() => window.microSynth.noteOff('test:rec'));
  await page.click('#stopButton');
  await page.waitForFunction(() => !window.microSynth.getState().recorder.recording && window.microSynth.getState().recorder.frames > 0);
  assert.equal(await page.locator('#exportButton').isEnabled(), true);
  assert.equal(await page.locator('#recordStatus').getAttribute('data-state'), 'ready');

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportButton')]);
  assert.match(download.suggestedFilename(), /^micro-synth-.+\.wav$/);
  const wav = readFileSync(await download.path());
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.ok(wav.length > 44 + 1000, `the file holds audio (${wav.length} bytes)`);

  await page.click('#clearButton');
  assert.equal(await page.locator('#exportButton').isEnabled(), false);
  assert.equal(await page.locator('#recordStatus').getAttribute('data-state'), 'idle');
});
