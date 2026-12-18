# micro synth

`micro synth` is a small, dependency-free browser synthesizer inspired by the
warm, immediate feel of classic Japanese poly synths. It is an original Web
Audio instrument, not a circuit-level emulation and not affiliated with any
hardware manufacturer.

## Run locally

The site is static. Serve the repository root so Safari and other browsers
use a normal HTTP origin:

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000> and press **START AUDIO**. No microphone,
sample upload, backend or script dependency is used. The two typefaces come
from Google Fonts and load without blocking; system fonts stand in offline.

## Controls

- Press **1 2 3 4 / Q W E R / A S D F / Z X C V** for the 16 chromatic notes.
- Hold several notes at once for chords. `KeyboardEvent.code` keeps the map
  stable when the keyboard layout language changes.
- `-` and `=` move the octave down and up. `Escape` or window blur releases
  every held note.
- On a phone, press the large 4×4 pads. Each pointer has its own note, so
  multi-touch chords work; pointer cancel and page backgrounding release notes.
- Use the **PADS / PIANO** switch to change to a real two-octave piano layout.
  Its lower octave uses **Z S X D C V G B H N J M** and its upper octave uses
  **Q 2 W 3 E R 5 T 6 Y 7 U**, with black keys on the intervening letters and
  numbers just like a desktop virtual piano.
- Switch OSC, FILTER, ENV, LFO and FX pages for the compact parameter groups.
  On a phone, ARP and REC are two more pages on the same row of tabs; on a
  computer the arpeggiator and the recorder are always on screen.
- The theme button in the top bar cycles four colour themes: STICKER (the
  default), BLUEPRINT, PETROL and PLUM NIGHT. The choice is remembered on this
  device, apart from the patch.
- Turn on the arpeggiator and hold notes from the computer keyboard, pads,
  piano or multiple touch pointers. BPM, rate, pattern, octave range and gate
  are saved locally without starting audio on page load.
- The FX page includes stereo chorus, drive, delay and a generated-impulse
  reverb. No sample or impulse file is downloaded.
- The master recorder captures the real post-FX output. **PLAY** previews it
  locally and **EXPORT WAV** writes 16-bit PCM RIFF/WAV, never a renamed WebM.
- **SAVE** stores a custom patch in `localStorage`; **RESET** restores FAT
  BASS; **RANDOM** creates constrained, playable variations.

The 13 factory patches cover bass, pads, leads, plucks, keys, brass, ambient
and acid/sequence sounds. The default FAT BASS patch uses saw and pulse
oscillators, a sub oscillator, short envelopes, a closed resonant filter,
chorus and a small amount of drive.
The engine supports eight voices by default, six at minimum, and steals the
oldest active voice when the selected limit is reached.

## Design

The look follows micro sampler: paper and stickers, a 3px outline and a hard
offset shadow on everything you can touch, and controls that drop into their
own shadow when pressed. `src/theme.js` picks the theme by setting
`data-theme` on `<html>` before the page paints; every colour lives in
`src/styles.css`.

One DOM serves both layouts. From 860px wide the board is a desktop grid:
display and patch bar, then arpeggiator and recorder, then the parameter pages
next to the keys. Below that the wrapper elements use `display: contents`, so
their parts sit on one column of rows sized for an iPhone. The board fills the
visible viewport; below 620px (600px on a phone) of height the page scrolls
instead of squeezing the keys.

## Audio details

AudioContext creation and resume happen from the explicit user gesture on
START AUDIO. The engine handles suspended/interrupted contexts, visibility
changes and the iOS audio-session unlock path. Each voice contains saw, custom
pulse-width pulse, sub and optional noise sources, amplifier and filter
envelopes, a high-pass filter, two cascaded low-pass stages, pitch/filter LFOs
and a click-safe release. The master chain adds stereo modulated-delay chorus,
feedback-limited delay, programmatic convolution reverb, saturation,
compression and a final soft clipper. Recorder capture is tapped after that
chain. Modern browsers capture PCM through an inline `AudioWorklet`; the first
compatibility fallback uses `ScriptProcessorNode`, and the final fallback
records a local media stream, decodes it in the AudioContext and still exports
a genuine PCM WAV. If none of those routes is available, recorder controls
report the limitation without affecting synth use.

## Deploys

The workflow in `.github/workflows/pages.yml` runs the checks and the browser
tests on pull requests. A push to `main` must pass the same `check` job before
the site is assembled as a Pages artifact and deployed. All asset paths are relative, so
the site works from the repository subpath:

```text
https://OWNER.github.io/micro-synth/
```

`.github/workflows/cloudflare.yml` also publishes every push to `main` to
Cloudflare Workers (`deploy/cloudflare.sh`, settings in
`cloudflare.config.ts`). It needs the repository secret
`CLOUDFLARE_API_TOKEN` and the variable `CLOUDFLARE_ACCOUNT_ID`; without them
the step is skipped with a note. The worker serves only its custom domain,
<https://micro-synth.ddbuild.dev>, attached to the `micro-synth` worker in the
Cloudflare dashboard (Domains & Routes). With the variable `SITE_URL` set to
that address, `deploy/verify-cloudflare.sh` compares the live files with the
commit after each deploy.

## Checks

```bash
node scripts/check.js
git diff --check
npm install --no-save --no-package-lock playwright@1.58.2
node --test tests/browser.test.cjs
```

The static checker verifies local HTML and manifest assets, JavaScript syntax,
duplicate declaration names, the four themes and the phone pages, and the
presence of keyboard, touch, lifecycle and audio-engine markers.

`tests/browser.test.cjs` drives the real page in Chrome (Playwright's `chrome`
channel): notes from pads and the keyboard, page tabs on a computer and on
phone sizes, the theme switch and its fallback, presets, sliders and saving,
the piano view, the arpeggiator and a recorded WAV export.

## License

MIT.
