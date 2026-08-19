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
sample upload, backend or external dependency is used.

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

The performance screen is constrained to the visible viewport on phones and
desktops. Controls and keys resize within that space, so neither keyboard mode
requires page scrolling.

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

## GitHub Pages

The workflow in `.github/workflows/pages.yml` runs syntax/static checks on pull
requests. A push to `main` must pass the same `check` job before the site is
assembled as a Pages artifact and deployed. All asset paths are relative, so
the site works from the repository subpath:

```text
https://OWNER.github.io/micro-synth/
```

## Checks

```bash
node --check src/main.js
node scripts/check.js
git diff --check
```

The static checker verifies local HTML and manifest assets, JavaScript syntax,
duplicate declaration names and the presence of keyboard, touch, lifecycle
and audio-engine markers.

## License

MIT.
